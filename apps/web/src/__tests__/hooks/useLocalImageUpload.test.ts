import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import toast from "react-hot-toast";
import { useLocalImageUpload } from "../../hooks/useLocalImageUpload";
import { uploadLocalImagesInMarkdown } from "../../services/image/localImageUploadService";
import { useEditorStore } from "../../store/editorStore";
import { useFileStore } from "../../store/fileStore";
import type { DesktopBridge } from "../../types/desktop";

vi.mock("react-hot-toast", () => {
  const fn = Object.assign(vi.fn(), {
    loading: vi.fn(() => "toast-id"),
    success: vi.fn(),
    error: vi.fn(),
    dismiss: vi.fn(),
  });
  return { default: fn };
});

vi.mock("../../services/image/localImageUploadService", () => ({
  uploadLocalImagesInMarkdown: vi.fn(),
}));

const makeFile = (path = "/ws/post/article.md") => ({
  name: "article.md",
  path,
  createdAt: new Date(),
  updatedAt: new Date(),
  size: 10,
  title: "文章",
});

describe("useLocalImageUpload", () => {
  const desktopSaveFile = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    window.wemdDesktop = {
      platform: "win32",
      fs: {
        saveFile: desktopSaveFile,
      },
    } as unknown as DesktopBridge;
    useFileStore.setState({
      currentFile: makeFile(),
      isDirty: false,
      lastSavedContent: "",
    });
    useEditorStore.setState({
      markdown: "![a](./a.png)",
    });
  });

  afterEach(() => {
    delete window.wemdDesktop;
  });

  it("桌面端打开文件时启用批量上传，浏览器环境下禁用", () => {
    const desktopHook = renderHook(() => useLocalImageUpload());
    expect(desktopHook.result.current.isDesktopEnv).toBe(true);
    expect(desktopHook.result.current.canUploadLocalImages).toBe(true);

    delete window.wemdDesktop;
    const webHook = renderHook(() => useLocalImageUpload());
    expect(webHook.result.current.isDesktopEnv).toBe(false);
    expect(webHook.result.current.canUploadLocalImages).toBe(false);
  });

  it("上传成功后通过 setMarkdown 更新正文并调用传入的 saveFile，不绕过保存队列", async () => {
    const callOrder: string[] = [];
    const setMarkdownSpy = vi.spyOn(useEditorStore.getState(), "setMarkdown");
    setMarkdownSpy.mockImplementation((next) => {
      callOrder.push(`setMarkdown:${next}`);
      useEditorStore.setState({ markdown: next });
    });
    const saveFile = vi.fn(async () => {
      callOrder.push(`saveFile:${useEditorStore.getState().markdown}`);
    });

    vi.mocked(uploadLocalImagesInMarkdown).mockResolvedValue({
      markdown: "![a](https://cdn.example.com/a.png)",
      uploaded: 1,
      failed: [],
    });

    const { result } = renderHook(() => useLocalImageUpload({ saveFile }));

    await act(async () => {
      await result.current.uploadLocalImages();
    });

    expect(uploadLocalImagesInMarkdown).toHaveBeenCalledWith(
      "![a](./a.png)",
      "/ws/post",
    );
    expect(callOrder).toEqual([
      "setMarkdown:![a](https://cdn.example.com/a.png)",
      "saveFile:![a](https://cdn.example.com/a.png)",
    ]);
    expect(saveFile).toHaveBeenCalledTimes(1);
    expect(desktopSaveFile).not.toHaveBeenCalled();
    expect(toast.success).toHaveBeenCalledWith("已上传 1 张图片");
  });

  it("无本地图片时不修改正文也不触发保存", async () => {
    const saveFile = vi.fn(async () => {});
    vi.mocked(uploadLocalImagesInMarkdown).mockResolvedValue({
      markdown: "纯文本",
      uploaded: 0,
      failed: [],
    });
    useEditorStore.setState({ markdown: "纯文本" });

    const { result } = renderHook(() => useLocalImageUpload({ saveFile }));
    await act(async () => {
      await result.current.uploadLocalImages();
    });

    expect(saveFile).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith("未发现本地图片", { icon: "ℹ️" });
  });

  it("上传期间若切换到其他文件，不覆盖新文件正文", async () => {
    const saveFile = vi.fn(async () => {});
    vi.mocked(uploadLocalImagesInMarkdown).mockImplementation(async () => {
      useFileStore.setState({ currentFile: makeFile("/ws/post/other.md") });
      useEditorStore.setState({ markdown: "# 另一篇" });
      return {
        markdown: "![a](https://cdn.example.com/a.png)",
        uploaded: 1,
        failed: [],
      };
    });

    const { result } = renderHook(() => useLocalImageUpload({ saveFile }));
    await act(async () => {
      await result.current.uploadLocalImages();
    });

    expect(useEditorStore.getState().markdown).toBe("# 另一篇");
    expect(saveFile).not.toHaveBeenCalled();
  });
});
