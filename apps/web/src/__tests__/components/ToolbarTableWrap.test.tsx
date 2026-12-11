import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Toolbar } from "../../components/Editor/Toolbar";
import { StorageProvider } from "../../storage/StorageContext";

describe("Toolbar 表格自动换行开关", () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: vi.fn((key: string) => store.get(key) ?? null),
      setItem: vi.fn((key: string, value: string) => {
        store.set(key, String(value));
      }),
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("在外链转脚注旁切换并立即更新按钮状态", () => {
    render(
      <StorageProvider>
        <Toolbar onInsert={vi.fn()} />
      </StorageProvider>,
    );

    const footnoteButton = screen.getByRole("button", {
      name: "外链转脚注：关闭",
    });
    const tableWrapButton = screen.getByRole("button", {
      name: "表格自动换行：关闭",
    });
    expect(
      footnoteButton.compareDocumentPosition(tableWrapButton) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    fireEvent.click(tableWrapButton);

    expect(
      screen.getByRole("button", { name: "表格自动换行：开启" }),
    ).toHaveClass("active");
    expect(localStorage.getItem("wemd-table-wrap")).toBe("true");
  });

  it("点击图片排版菜单展示 4 种排版并可插入横滑图组模板", () => {
    const onInsert = vi.fn();
    render(
      <StorageProvider>
        <Toolbar onInsert={onInsert} />
      </StorageProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "图片排版" }));
    expect(
      screen.getByRole("button", { name: "双图并排" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "三图网格" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "1大2小拼图" }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "横滑图组" }));

    expect(onInsert).toHaveBeenCalledWith(
      "\n::: image-slider\n",
      "\n:::\n",
      expect.stringContaining("![图片1]"),
    );
  });
});
