import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import toast from "react-hot-toast";
import {
  OFFICIAL_IMAGE_UPLOAD_INTERVAL_MS,
  useLocalImageUpload,
} from "../../hooks/useLocalImageUpload";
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
  size: 10,
  title: "文章",
});

const makeResult = (
  overrides: Partial<{
    markdown: string;
    uploaded: number;
    failed: Array<{ src: string; reason: string }>;
    replacements: Map<string, string>;
    rateLimited: boolean;
    skipped: number;
  }> = {},
) => {
  const uploaded = overrides.uploaded ?? 1;
  return {
    markdown: "![a](https://cdn.example.com/a.png)",
    uploaded,
    failed: [] as Array<{ src: string; reason: string }>,
    replacements:
      uploaded > 0
        ? new Map([["/ws/post/a.png", "https://cdn.example.com/a.png"]])
        : new Map<string, string>(),
    rateLimited: false,
    skipped: 0,
    ...overrides,
  };
};

describe("useLocalImageUpload", () => {
  const desktopSaveFile = vi.fn();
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
    vi.unstubAllGlobals();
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

    vi.mocked(uploadLocalImagesInMarkdown).mockResolvedValue(makeResult());

    const { result } = renderHook(() => useLocalImageUpload({ saveFile }));

    await act(async () => {
      await result.current.uploadLocalImages();
    });

    expect(uploadLocalImagesInMarkdown).toHaveBeenCalledWith(
      "![a](./a.png)",
      "/ws/post",
      expect.objectContaining({
        minIntervalMs: OFFICIAL_IMAGE_UPLOAD_INTERVAL_MS,
      }),
    );
    expect(callOrder).toEqual([
      "setMarkdown:![a](https://cdn.example.com/a.png)",
      "saveFile:![a](https://cdn.example.com/a.png)",
    ]);
    expect(saveFile).toHaveBeenCalledTimes(1);
    expect(desktopSaveFile).not.toHaveBeenCalled();
    expect(toast.success).toHaveBeenCalledWith("已上传 1 张图片");
  });

  it("自有图床不做节流，官方图床按 2.5 秒间隔请求", async () => {
    vi.mocked(uploadLocalImagesInMarkdown).mockResolvedValue(makeResult());
    const { result } = renderHook(() =>
      useLocalImageUpload({ saveFile: vi.fn() }),
    );

    await act(async () => {
      await result.current.uploadLocalImages();
    });
    expect(uploadLocalImagesInMarkdown).toHaveBeenLastCalledWith(
      expect.any(String),
      "/ws/post",
      expect.objectContaining({
        minIntervalMs: OFFICIAL_IMAGE_UPLOAD_INTERVAL_MS,
      }),
    );

    localStorage.setItem("imageHostConfig", JSON.stringify({ type: "s3" }));
    await act(async () => {
      await result.current.uploadLocalImages();
    });
    expect(uploadLocalImagesInMarkdown).toHaveBeenLastCalledWith(
      expect.any(String),
      "/ws/post",
      expect.objectContaining({ minIntervalMs: 0 }),
    );
  });

  it("上传期间继续编辑同一篇文章时，按最新正文重放替换而不是覆盖旧快照", async () => {
    const saveFile = vi.fn(async () => {});
    vi.mocked(uploadLocalImagesInMarkdown).mockImplementation(async () => {
      // 模拟上传耗时几秒期间用户继续输入
      useEditorStore.setState({
        markdown: "开头\n![a](./a.png)\n上传时新写的一段",
      });
      return makeResult();
    });

    const { result } = renderHook(() => useLocalImageUpload({ saveFile }));
    await act(async () => {
      await result.current.uploadLocalImages();
    });

    expect(useEditorStore.getState().markdown).toBe(
      "开头\n![a](https://cdn.example.com/a.png)\n上传时新写的一段",
    );
    expect(saveFile).toHaveBeenCalledTimes(1);
  });

  it("上传期间用户删掉了图片时不写回也不保存", async () => {
    const saveFile = vi.fn(async () => {});
    vi.mocked(uploadLocalImagesInMarkdown).mockImplementation(async () => {
      useEditorStore.setState({ markdown: "只剩这段文字" });
      return makeResult();
    });

    const { result } = renderHook(() => useLocalImageUpload({ saveFile }));
    await act(async () => {
      await result.current.uploadLocalImages();
    });

    expect(useEditorStore.getState().markdown).toBe("只剩这段文字");
    expect(saveFile).not.toHaveBeenCalled();
  });

  it("上传进度写入 loading toast", async () => {
    vi.mocked(uploadLocalImagesInMarkdown).mockImplementation(
      async (_markdown, _baseDir, deps) => {
        deps?.onProgress?.(0, 3);
        deps?.onProgress?.(2, 3);
        return makeResult();
      },
    );

    const { result } = renderHook(() =>
      useLocalImageUpload({ saveFile: vi.fn() }),
    );
    await act(async () => {
      await result.current.uploadLocalImages();
    });

    expect(toast.loading).toHaveBeenCalledWith("正在上传本地图片 (2/3)...", {
      id: "toast-id",
    });
  });

  it("官方图床限流时提示剩余图片稍后再试", async () => {
    vi.mocked(uploadLocalImagesInMarkdown).mockResolvedValue(
      makeResult({
        uploaded: 2,
        failed: [{ src: "c.png", reason: "Too Many Requests" }],
        replacements: new Map([
          ["/ws/post/a.png", "https://cdn.example.com/a.png"],
        ]),
        rateLimited: true,
        skipped: 4,
      }),
    );

    const { result } = renderHook(() =>
      useLocalImageUpload({ saveFile: vi.fn() }),
    );
    await act(async () => {
      await result.current.uploadLocalImages();
    });

    expect(toast.error).toHaveBeenCalledWith(
      "官方图床提示请求过于频繁，已上传 2 张，剩余 5 张未上传，请稍后再试",
    );
  });

  it("无本地图片时不修改正文也不触发保存", async () => {
    const saveFile = vi.fn(async () => {});
    vi.mocked(uploadLocalImagesInMarkdown).mockResolvedValue(
      makeResult({ markdown: "纯文本", uploaded: 0 }),
    );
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
      return makeResult();
    });

    const { result } = renderHook(() => useLocalImageUpload({ saveFile }));
    await act(async () => {
      await result.current.uploadLocalImages();
    });

    expect(useEditorStore.getState().markdown).toBe("# 另一篇");
    expect(saveFile).not.toHaveBeenCalled();
  });

  it("按当前正文实时统计去重后的本地图片数量并忽略代码块与粘贴占位符", () => {
    useEditorStore.setState({
      markdown: [
        "![a](./a.png)",
        "![a2](a.png)",
        "![b](./sub/b.jpg)",
        "![上传中... paste.png](wemd-upload-1730000000-xyz)",
        "```md",
        "![code](./c.png)",
        "```",
        "![remote](https://cdn.example.com/d.png)",
      ].join("\n"),
    });

    const { result, rerender } = renderHook(() => useLocalImageUpload());
    expect(result.current.localImageCount).toBe(2);

    act(() => {
      useEditorStore.setState({
        markdown: "![remote](https://cdn.example.com/d.png)",
      });
    });
    rerender();
    expect(result.current.localImageCount).toBe(0);
  });

  it("非桌面端或未打开本地文件时 localImageCount 为 0", () => {
    useEditorStore.setState({ markdown: "![a](./a.png)" });
    useFileStore.setState({ currentFile: null });

    const { result, unmount } = renderHook(() => useLocalImageUpload());
    expect(result.current.localImageCount).toBe(0);
    unmount();

    delete window.wemdDesktop;
    useFileStore.setState({ currentFile: makeFile() });
    const webHook = renderHook(() => useLocalImageUpload());
    expect(webHook.result.current.localImageCount).toBe(0);
  });

  it("上传过程中暴露 uploadProgress，结束后重置为 null", async () => {
    let resolveUpload!: (value: ReturnType<typeof makeResult>) => void;
    vi.mocked(uploadLocalImagesInMarkdown).mockImplementation(
      (_markdown, _baseDir, deps) => {
        deps?.onProgress?.(1, 3);
        return new Promise((resolve) => {
          resolveUpload = resolve;
        });
      },
    );

    const { result } = renderHook(() =>
      useLocalImageUpload({ saveFile: vi.fn() }),
    );
    let promise!: Promise<void>;
    act(() => {
      promise = result.current.uploadLocalImages();
    });
    expect(result.current.uploadingLocalImages).toBe(true);
    expect(result.current.uploadProgress).toEqual({ done: 1, total: 3 });

    await act(async () => {
      resolveUpload(makeResult());
      await promise;
    });
    expect(result.current.uploadingLocalImages).toBe(false);
    expect(result.current.uploadProgress).toBeNull();
  });

  it("上传期间 hook 重新挂载仍保留上传态且不并发重入", async () => {
    let resolveUpload!: (value: ReturnType<typeof makeResult>) => void;
    vi.mocked(uploadLocalImagesInMarkdown).mockImplementation(
      (_markdown, _baseDir, deps) => {
        deps?.onProgress?.(2, 5);
        return new Promise((resolve) => {
          resolveUpload = resolve;
        });
      },
    );

    const first = renderHook(() => useLocalImageUpload({ saveFile: vi.fn() }));
    let promise!: Promise<void>;
    act(() => {
      promise = first.result.current.uploadLocalImages();
    });
    first.unmount();

    const remounted = renderHook(() =>
      useLocalImageUpload({ saveFile: vi.fn() }),
    );
    expect(remounted.result.current.uploadingLocalImages).toBe(true);
    expect(remounted.result.current.uploadProgress).toEqual({
      done: 2,
      total: 5,
    });

    await act(async () => {
      await remounted.result.current.uploadLocalImages();
    });
    expect(uploadLocalImagesInMarkdown).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveUpload(makeResult());
      await promise;
    });
    expect(remounted.result.current.uploadingLocalImages).toBe(false);
    expect(remounted.result.current.uploadProgress).toBeNull();
  });

  it("自有图床限流时提示文案不误标为官方图床", async () => {
    localStorage.setItem("imageHostConfig", JSON.stringify({ type: "s3" }));
    vi.mocked(uploadLocalImagesInMarkdown).mockResolvedValue(
      makeResult({
        uploaded: 1,
        failed: [{ src: "b.png", reason: "429" }],
        rateLimited: true,
        skipped: 2,
      }),
    );

    const { result } = renderHook(() =>
      useLocalImageUpload({ saveFile: vi.fn() }),
    );
    await act(async () => {
      await result.current.uploadLocalImages();
    });

    expect(toast.error).toHaveBeenCalledWith(
      "图床提示请求过于频繁，已上传 1 张，剩余 3 张未上传，请稍后再试",
    );
  });
});
