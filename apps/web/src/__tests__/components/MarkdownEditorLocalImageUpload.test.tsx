import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MarkdownEditor } from "../../components/Editor/MarkdownEditor";
import { uploadLocalImagesInMarkdown } from "../../services/image/localImageUploadService";
import { useEditorStore } from "../../store/editorStore";
import { useFileStore } from "../../store/fileStore";
import type { DesktopBridge } from "../../types/desktop";

vi.mock("../../components/Editor/Toolbar", () => ({
  Toolbar: () => <div data-testid="mock-toolbar" />,
}));

vi.mock("../../components/Editor/SaveIndicator", () => ({
  SaveIndicator: () => <div data-testid="mock-save-indicator" />,
}));

vi.mock("../../components/Editor/AiRewrite/AiRewriteLauncher", () => ({
  AiRewriteLauncher: () => null,
}));

vi.mock(
  "../../services/image/localImageUploadService",
  async (importOriginal) => {
    const actual =
      await importOriginal<
        typeof import("../../services/image/localImageUploadService")
      >();
    return { ...actual, uploadLocalImagesInMarkdown: vi.fn() };
  },
);

const makeFile = (path = "/ws/post/article.md") => ({
  name: "article.md",
  path,
  createdAt: new Date(),
  updatedAt: new Date(),
  size: 12,
  title: "文章",
});

describe("MarkdownEditor 本地图片按需上传按钮", () => {
  const storageMap = new Map<string, string>();

  beforeEach(() => {
    vi.clearAllMocks();
    storageMap.clear();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => storageMap.get(key) ?? null,
      setItem: (key: string, value: string) => {
        storageMap.set(key, String(value));
      },
      removeItem: (key: string) => {
        storageMap.delete(key);
      },
      clear: () => {
        storageMap.clear();
      },
    });
    useEditorStore.setState({ markdown: "" });
    useFileStore.setState({ currentFile: null });
    delete window.wemdDesktop;
  });

  afterEach(() => {
    delete window.wemdDesktop;
    useFileStore.setState({ currentFile: null });
    vi.unstubAllGlobals();
  });

  it("非桌面端或无本地图片时完全不渲染按钮", () => {
    useEditorStore.setState({ markdown: "![a](./a.png)" });
    useFileStore.setState({ currentFile: makeFile() });

    const webView = render(<MarkdownEditor />);
    expect(
      screen.queryByRole("button", { name: /上传本地图片/ }),
    ).not.toBeInTheDocument();
    webView.unmount();

    window.wemdDesktop = {
      platform: "darwin",
      fs: {},
    } as unknown as DesktopBridge;
    useEditorStore.setState({
      markdown:
        "```md\n![code](./a.png)\n```\n![cdn](https://img.wemd.app/a.png)",
    });

    render(<MarkdownEditor />);
    expect(
      screen.queryByRole("button", { name: /上传本地图片/ }),
    ).not.toBeInTheDocument();
  });

  it("桌面端检测到本地图片时在编辑器栏右侧按需显示，上传完成后自动隐藏", async () => {
    window.wemdDesktop = {
      platform: "darwin",
      fs: {},
    } as unknown as DesktopBridge;
    useFileStore.setState({ currentFile: makeFile() });
    useEditorStore.setState({
      markdown: "![a](./a.png)\n![a-dup](a.png)\n![b](./sub/b.png)",
    });

    const saveFile = vi.fn(async () => {});
    let resolveUpload!: () => void;
    vi.mocked(uploadLocalImagesInMarkdown).mockImplementation(
      (_markdown, _baseDir, deps) => {
        deps?.onProgress?.(1, 2);
        return new Promise((resolve) => {
          resolveUpload = () =>
            resolve({
              markdown:
                "![a](https://cdn.example.com/a.png)\n![a-dup](https://cdn.example.com/a.png)\n![b](https://cdn.example.com/b.png)",
              uploaded: 2,
              failed: [],
              replacements: new Map([
                ["/ws/post/a.png", "https://cdn.example.com/a.png"],
                ["/ws/post/sub/b.png", "https://cdn.example.com/b.png"],
              ]),
              rateLimited: false,
              skipped: 0,
            });
        });
      },
    );

    render(<MarkdownEditor onSaveFile={saveFile} />);

    const button = screen.getByRole("button", { name: "上传本地图片 (2)" });
    expect(button.closest(".editor-header")).not.toBeNull();

    fireEvent.click(button);

    expect(screen.getByRole("button", { name: "上传中 (1/2)" })).toBeDisabled();

    await act(async () => {
      resolveUpload();
    });

    expect(saveFile).toHaveBeenCalledTimes(1);
    expect(
      screen.queryByRole("button", { name: /上传本地图片|上传中/ }),
    ).not.toBeInTheDocument();
  });
});
