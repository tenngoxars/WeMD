import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { ThemePanel } from "../../components/Theme/ThemePanel";
import { useThemeStore } from "../../store/themeStore";
import { useEditorStore } from "../../store/editorStore";
import { useHistoryStore } from "../../store/historyStore";
import { useUITheme } from "../../hooks/useUITheme";

// Mock stores and hooks
vi.mock("../../store/themeStore");
vi.mock("../../store/editorStore");
vi.mock("../../store/historyStore");
vi.mock("../../hooks/useUITheme");
vi.mock("../../lib/platformAdapter", () => ({
  platformActions: {
    shouldPersistHistory: () => true,
  },
}));

// Mock ThemeDesigner to avoid complex dependencies
vi.mock("../../components/Theme/ThemeDesigner", async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import("../../components/Theme/ThemeDesigner")
    >();
  return {
    ...actual,
    ThemeDesigner: () => <div data-testid="theme-designer">Theme Designer</div>,
  };
});

describe("ThemePanel", () => {
  const mockSelectTheme = vi.fn();
  const mockSetDefaultTheme = vi.fn();
  const mockCreateTheme = vi.fn();
  const mockUpdateTheme = vi.fn();
  const mockDeleteTheme = vi.fn();
  const mockDuplicateTheme = vi.fn();
  const mockPersistActiveSnapshot = vi.fn();

  const mockThemes = [
    {
      id: "default",
      name: "默认主题",
      css: "",
      isBuiltIn: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
    {
      id: "bauhaus",
      name: "包豪斯",
      css: "#wemd{}",
      isBuiltIn: true,
      isSelectable: false,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
    {
      id: "custom1",
      name: "自定义主题",
      css: "body{}",
      isBuiltIn: false,
      editorMode: "css" as const,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
    {
      id: "visual1",
      name: "可视化主题",
      css: "#wemd {}",
      isBuiltIn: false,
      editorMode: "visual" as const,
      designerVariables: undefined,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
  ];

  beforeEach(() => {
    vi.clearAllMocks();

    vi.mocked(useThemeStore).mockImplementation((selector) => {
      const state = {
        themeId: "default",
        themeName: "默认主题",
        customCSS: "",
        defaultThemeId: null,
        customThemes: mockThemes.filter((theme) => !theme.isBuiltIn),
        selectTheme: mockSelectTheme,
        setDefaultTheme: mockSetDefaultTheme,
        getDefaultTheme: () => ({ id: "default", name: "默认主题", css: "" }),
        setCustomCSS: vi.fn(),
        getThemeCSS: vi.fn().mockReturnValue(""),
        getAllThemes: () => mockThemes,
        createTheme: mockCreateTheme,
        updateTheme: mockUpdateTheme,
        deleteTheme: mockDeleteTheme,
        duplicateTheme: mockDuplicateTheme,
        exportTheme: vi.fn(),
        exportThemeCSS: vi.fn(),
        importTheme: vi.fn().mockResolvedValue(true),
        workspaceBackend: null,
        workspaceId: null,
        pendingLocalOnlyThemes: [],
        workspaceFileBroken: false,
        setWorkspaceThemeBackend: vi.fn(),
        loadWorkspaceThemes: vi.fn().mockResolvedValue(undefined),
        acceptPendingThemes: vi.fn(),
        dismissPendingThemes: vi.fn(),
        snoozePendingThemes: vi.fn(),
      };
      return selector(state);
    });
    (useThemeStore as unknown as { getState: () => unknown }).getState =
      () => ({
        themeId: "default",
        customThemes: mockThemes.filter((theme) => !theme.isBuiltIn),
      });

    // Setup editor store mock
    vi.mocked(useEditorStore).mockImplementation(((
      selector?: (state: { markdown: string }) => unknown,
    ) => {
      const state = { markdown: "# Test" };
      return typeof selector === "function" ? selector(state) : state;
    }) as unknown as typeof useEditorStore);
    // Also mock getState for direct calls
    (useEditorStore as unknown as { getState: () => unknown }).getState =
      () => ({
        markdown: "# Test",
      });

    vi.mocked(useHistoryStore).mockImplementation((selector) => {
      const state = {
        history: [],
        loading: false,
        filter: "",
        activeId: null,
        active: null,
        loadHistory: vi.fn(),
        setFilter: vi.fn(),
        openEntry: vi.fn(),
        saveSnapshot: vi.fn(),
        persistActiveSnapshot: mockPersistActiveSnapshot,
        deleteEntry: vi.fn(),
        clearHistory: vi.fn(),
        updateTitle: vi.fn(),
      };
      return selector(state);
    });
    (useThemeStore as unknown as { getState: () => unknown }).getState =
      () => ({
        themeId: "default",
        customThemes: mockThemes.filter((theme) => !theme.isBuiltIn),
      });

    vi.mocked(useUITheme).mockImplementation((selector) => {
      const state = { theme: "default" as const, setTheme: vi.fn() };
      return selector(state);
    });
    (useThemeStore as unknown as { getState: () => unknown }).getState =
      () => ({
        themeId: "default",
        customThemes: mockThemes.filter((theme) => !theme.isBuiltIn),
      });
  });

  it("renders when open", () => {
    render(<ThemePanel open={true} onClose={() => {}} />);

    expect(screen.getByText("文章主题")).toBeInTheDocument();
    expect(
      screen.getByText("选择、创建或导入公众号排版主题"),
    ).toBeInTheDocument();
    expect(screen.getByText("新建自定义主题")).toBeInTheDocument();
  });

  it("does not render when closed", () => {
    render(<ThemePanel open={false} onClose={() => {}} />);

    expect(screen.queryByText("文章主题")).not.toBeInTheDocument();
  });

  it("displays built-in and custom themes", () => {
    render(<ThemePanel open={true} onClose={() => {}} />);

    expect(screen.getByText("默认主题")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "自定义主题" }),
    ).toBeInTheDocument();
    expect(screen.getByText("内置主题")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "包豪斯" }),
    ).not.toBeInTheDocument();
  });

  it("calls onClose when close button clicked", () => {
    const mockOnClose = vi.fn();
    render(<ThemePanel open={true} onClose={mockOnClose} />);

    fireEvent.click(screen.getByLabelText("关闭"));
    expect(mockOnClose).toHaveBeenCalled();
  });

  it("selects a theme when clicked", () => {
    render(<ThemePanel open={true} onClose={() => {}} />);

    fireEvent.click(screen.getByRole("button", { name: "自定义主题" }));

    const nameInput = screen.getByPlaceholderText("输入主题名称...");
    expect(nameInput).toHaveValue("自定义主题");
  });

  it("enters creation mode when new theme button clicked", () => {
    render(<ThemePanel open={true} onClose={() => {}} />);

    fireEvent.click(screen.getByText("新建自定义主题"));

    expect(screen.getByText("选择创建方式")).toBeInTheDocument();
    expect(screen.getByText("可视化设计")).toBeInTheDocument();
    expect(screen.getByText("手写 CSS")).toBeInTheDocument();
  });

  it("intercepts switching themes when there are unsaved changes", () => {
    render(<ThemePanel open={true} onClose={() => {}} />);

    fireEvent.click(screen.getByRole("button", { name: "自定义主题" }));
    const nameInput = screen.getByPlaceholderText("输入主题名称...");
    fireEvent.change(nameInput, { target: { value: "已改名未保存" } });

    fireEvent.click(screen.getByRole("button", { name: "默认主题" }));
    expect(screen.getByText("有未保存的更改")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "继续编辑" }));
    expect(screen.queryByText("有未保存的更改")).not.toBeInTheDocument();
    expect(nameInput).toHaveValue("已改名未保存");

    fireEvent.click(screen.getByRole("button", { name: "默认主题" }));
    fireEvent.click(screen.getByRole("button", { name: "放弃更改" }));
    expect(screen.getByPlaceholderText("输入主题名称...")).toHaveValue(
      "默认主题",
    );
  });

  it("supports converting a visual theme to pure CSS mode", () => {
    render(<ThemePanel open={true} onClose={() => {}} />);

    fireEvent.click(screen.getByRole("button", { name: "可视化主题" }));
    fireEvent.click(screen.getByRole("button", { name: "转为纯 CSS" }));
    expect(screen.getByText("转为纯 CSS 主题？")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "确认转换" }));
    expect(mockUpdateTheme).toHaveBeenCalledWith(
      "visual1",
      expect.objectContaining({
        editorMode: "css",
        designerVariables: undefined,
      }),
    );
  });

  it("supports toggling preview viewport and color scheme independently", () => {
    render(<ThemePanel open={true} onClose={() => {}} />);

    fireEvent.click(screen.getByLabelText("手机预览"));
    fireEvent.click(screen.getByLabelText("深色预览"));

    const preview = document.querySelector(".theme-live-preview");
    expect(preview).toHaveAttribute("data-viewport", "mobile");
    expect(preview).toHaveAttribute("data-color-scheme", "dark");
  });

  it("accepts both .json and .css files for theme import", () => {
    render(<ThemePanel open={true} onClose={() => {}} />);
    const fileInput = document.querySelector(
      'input[type="file"]',
    ) as HTMLInputElement;
    expect(fileInput.accept).toBe(".json,.css");
  });

  it("intercepts import when there are unsaved changes and trims saved name", async () => {
    render(<ThemePanel open={true} onClose={() => {}} />);

    fireEvent.click(screen.getByRole("button", { name: "自定义主题" }));
    const nameInput = screen.getByPlaceholderText("输入主题名称...");
    fireEvent.change(nameInput, { target: { value: "  新名称  " } });

    fireEvent.click(screen.getByText("导入主题"));
    expect(screen.getByText("有未保存的更改")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "继续编辑" }));
    fireEvent.click(screen.getByRole("button", { name: "保存修改" }));

    await waitFor(() => {
      expect(nameInput).toHaveValue("新名称");
      expect(screen.getByRole("button", { name: "保存修改" })).toBeDisabled();
    });
  });

  it("supports setting and clearing default theme", () => {
    const { rerender } = render(<ThemePanel open={true} onClose={() => {}} />);

    fireEvent.click(screen.getByRole("button", { name: "自定义主题" }));
    fireEvent.click(screen.getByRole("button", { name: "设为默认" }));
    expect(mockSetDefaultTheme).toHaveBeenCalledWith("custom1");

    vi.mocked(useThemeStore).mockImplementation((selector) => {
      const state = {
        themeId: "default",
        themeName: "默认主题",
        customCSS: "",
        defaultThemeId: "custom1",
        customThemes: mockThemes.filter((theme) => !theme.isBuiltIn),
        selectTheme: mockSelectTheme,
        setDefaultTheme: mockSetDefaultTheme,
        getDefaultTheme: () => ({
          id: "custom1",
          name: "自定义主题",
          css: "body{}",
        }),
        setCustomCSS: vi.fn(),
        getThemeCSS: vi.fn().mockReturnValue(""),
        getAllThemes: () => mockThemes,
        createTheme: mockCreateTheme,
        updateTheme: mockUpdateTheme,
        deleteTheme: mockDeleteTheme,
        duplicateTheme: mockDuplicateTheme,
        exportTheme: vi.fn(),
        exportThemeCSS: vi.fn(),
        importTheme: vi.fn().mockResolvedValue(true),
        workspaceBackend: null,
        workspaceId: null,
        pendingLocalOnlyThemes: [],
        workspaceFileBroken: false,
        setWorkspaceThemeBackend: vi.fn(),
        loadWorkspaceThemes: vi.fn().mockResolvedValue(undefined),
        acceptPendingThemes: vi.fn(),
        dismissPendingThemes: vi.fn(),
        snoozePendingThemes: vi.fn(),
      };
      return selector(state);
    });

    rerender(<ThemePanel open={true} onClose={() => {}} />);
    expect(screen.getByText("默认")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "取消默认" }));
    expect(mockSetDefaultTheme).toHaveBeenCalledWith(null);
  });
});
