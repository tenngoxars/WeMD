import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useActiveFilePersistence } from "../../hooks/useActiveFilePersistence";
import { useFileSystem } from "../../hooks/useFileSystem";
import { LAST_FILE_KEY, WORKSPACE_KEY } from "../../hooks/useFileSystemHelpers";
import type { StorageAdapter } from "../../storage/StorageAdapter";

const mocks = vi.hoisted(() => {
  const toast = Object.assign(vi.fn(), {
    success: vi.fn(),
    error: vi.fn(),
  });

  const fileStoreState = {
    workspacePath: "/ws" as string | null,
    workspaceRevision: 0,
    files: [] as unknown[],
    currentFile: null as { name: string; path: string; title?: string } | null,
    isLoading: false,
    isSaving: false,
    lastSavedContent: "",
    lastSavedAt: null as Date | null,
    isDirty: false,
    isRestoring: false,
    setWorkspacePath: vi.fn((path: string | null) => {
      fileStoreState.workspacePath = path;
    }),
    bumpWorkspaceRevision: vi.fn(() => {
      fileStoreState.workspaceRevision += 1;
    }),
    setFiles: vi.fn((files: unknown[]) => {
      fileStoreState.files = files;
    }),
    setCurrentFile: vi.fn(
      (file: { name: string; path: string; title?: string } | null) => {
        fileStoreState.currentFile = file;
      },
    ),
    setLoading: vi.fn((loading: boolean) => {
      fileStoreState.isLoading = loading;
    }),
    setSaving: vi.fn((saving: boolean) => {
      fileStoreState.isSaving = saving;
    }),
    setLastSavedContent: vi.fn((content: string) => {
      fileStoreState.lastSavedContent = content;
    }),
    setLastSavedAt: vi.fn((at: Date | null) => {
      fileStoreState.lastSavedAt = at;
    }),
    setIsDirty: vi.fn((dirty: boolean) => {
      fileStoreState.isDirty = dirty;
    }),
    setIsRestoring: vi.fn((restoring: boolean) => {
      fileStoreState.isRestoring = restoring;
    }),
  };

  const editorStoreState = {
    markdown: "",
    setMarkdown: vi.fn((md: string) => {
      editorStoreState.markdown = md;
    }),
  };

  const themeStoreState = {
    themeId: "default",
    themeName: "默认主题",
    selectTheme: vi.fn(),
    getAllThemes: () => [{ id: "default", name: "默认主题" }],
  };

  const storageContext = {
    adapter: null as StorageAdapter | null,
    ready: false,
    type: "indexeddb" as "indexeddb" | "filesystem",
  };

  return {
    toast,
    fileStoreState,
    editorStoreState,
    themeStoreState,
    storageContext,
    useFileSystemEffectsMock: vi.fn(),
  };
});

vi.mock("react-hot-toast", () => ({
  default: mocks.toast,
}));

vi.mock("../../hooks/useFileSystemEffects", () => ({
  useFileSystemEffects: mocks.useFileSystemEffectsMock,
}));

vi.mock("../../storage/StorageContext", () => ({
  useStorageContext: () => mocks.storageContext,
}));

vi.mock("../../store/fileStore", () => ({
  useFileStore: Object.assign(
    vi.fn(() => mocks.fileStoreState),
    {
      getState: vi.fn(() => mocks.fileStoreState),
    },
  ),
}));

vi.mock("../../store/editorStore", () => ({
  useEditorStore: Object.assign(
    vi.fn(() => mocks.editorStoreState),
    {
      getState: vi.fn(() => mocks.editorStoreState),
    },
  ),
}));

vi.mock("../../store/themeStore", () => ({
  useThemeStore: Object.assign(
    vi.fn(() => mocks.themeStoreState),
    {
      getState: vi.fn(() => mocks.themeStoreState),
    },
  ),
}));

const createLocalStorageMock = () => {
  const store = new Map<string, string>();
  return {
    store,
    getItem: vi.fn((key: string) => store.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => {
      store.set(key, value);
    }),
    removeItem: vi.fn((key: string) => {
      store.delete(key);
    }),
    clear: vi.fn(() => {
      store.clear();
    }),
  };
};

describe("useActiveFilePersistence 草稿建档与桌面端工作区恢复", () => {
  let localStorageMock: ReturnType<typeof createLocalStorageMock>;

  beforeEach(() => {
    vi.clearAllMocks();
    localStorageMock = createLocalStorageMock();
    vi.stubGlobal("localStorage", localStorageMock);
    Reflect.deleteProperty(window, "wemdDesktop");

    mocks.fileStoreState.workspacePath = "/ws";
    mocks.fileStoreState.workspaceRevision = 0;
    mocks.fileStoreState.files = [];
    mocks.fileStoreState.currentFile = null;
    mocks.fileStoreState.lastSavedContent = "";
    mocks.fileStoreState.lastSavedAt = null;
    mocks.fileStoreState.isDirty = false;
    mocks.fileStoreState.isRestoring = false;
    mocks.editorStoreState.markdown = "";
    mocks.storageContext.adapter = null;
    mocks.storageContext.ready = false;
    mocks.storageContext.type = "indexeddb";
  });

  afterEach(() => {
    Reflect.deleteProperty(window, "wemdDesktop");
    vi.unstubAllGlobals();
  });

  it("桌面端无当前文件且正文非空按 Ctrl+S 时自动建档落盘并绑定 currentFile", async () => {
    const createFile = vi.fn(async () => ({
      success: true,
      filePath: "/ws/测试文章.md",
      filename: "测试文章.md",
    }));
    const refreshFiles = vi.fn(async () => {});
    mocks.editorStoreState.markdown = "# 测试文章\n\n正文内容";

    const { result } = renderHook(() =>
      useActiveFilePersistence({
        adapter: null,
        desktop: { fs: { createFile } } as never,
        storageReady: false,
        storageType: "indexeddb",
        workspacePath: "/ws",
        refreshFiles,
        resolveAvailableFilePath: vi.fn(async (_dir, fileName) => ({
          fileName,
          filePath: fileName,
        })),
        setCurrentFile: mocks.fileStoreState.setCurrentFile,
        setIsDirty: mocks.fileStoreState.setIsDirty,
        setLastSavedAt: mocks.fileStoreState.setLastSavedAt,
        setLastSavedContent: mocks.fileStoreState.setLastSavedContent,
        setSaving: mocks.fileStoreState.setSaving,
      }),
    );

    let saved = false;
    await act(async () => {
      saved = await result.current(true);
    });

    expect(saved).toBe(true);
    expect(createFile).toHaveBeenCalledWith({
      filename: "测试文章.md",
      content: expect.stringContaining("# 测试文章\n\n正文内容"),
    });
    expect(mocks.fileStoreState.currentFile).toMatchObject({
      name: "测试文章.md",
      path: "/ws/测试文章.md",
      title: "测试文章",
    });
    expect(localStorageMock.setItem).toHaveBeenCalledWith(
      LAST_FILE_KEY,
      "/ws/测试文章.md",
    );
    expect(refreshFiles).toHaveBeenCalledTimes(1);
    expect(mocks.toast.success).toHaveBeenCalledWith(
      "已创建并保存「测试文章.md」",
    );
  });

  it("桌面端无当前文件且正文为空按 Ctrl+S 时给出明确提示且不建空文件", async () => {
    const createFile = vi.fn();
    mocks.editorStoreState.markdown = "   \n ";

    const { result } = renderHook(() =>
      useActiveFilePersistence({
        adapter: null,
        desktop: { fs: { createFile } } as never,
        storageReady: false,
        storageType: "indexeddb",
        workspacePath: "/ws",
        refreshFiles: vi.fn(async () => {}),
        resolveAvailableFilePath: vi.fn(async (_dir, fileName) => ({
          fileName,
          filePath: fileName,
        })),
        setCurrentFile: mocks.fileStoreState.setCurrentFile,
        setIsDirty: mocks.fileStoreState.setIsDirty,
        setLastSavedAt: mocks.fileStoreState.setLastSavedAt,
        setLastSavedContent: mocks.fileStoreState.setLastSavedContent,
        setSaving: mocks.fileStoreState.setSaving,
      }),
    );

    let saved = false;
    await act(async () => {
      saved = await result.current(true);
    });

    expect(saved).toBe(true);
    expect(createFile).not.toHaveBeenCalled();
    expect(mocks.toast).toHaveBeenCalledWith(
      "当前未打开文章且内容为空，请先新建文章或输入内容",
      { icon: "ℹ️" },
    );
  });

  it("桌面端未选择工作区（欢迎页）时不自动建档", async () => {
    const createFile = vi.fn();
    mocks.fileStoreState.workspacePath = null;
    mocks.editorStoreState.markdown = "# 欢迎使用 WeMD";

    const { result } = renderHook(() =>
      useActiveFilePersistence({
        adapter: null,
        desktop: { fs: { createFile } } as never,
        storageReady: false,
        storageType: "indexeddb",
        workspacePath: null,
        refreshFiles: vi.fn(async () => {}),
        resolveAvailableFilePath: vi.fn(async (_dir, fileName) => ({
          fileName,
          filePath: fileName,
        })),
        setCurrentFile: mocks.fileStoreState.setCurrentFile,
        setIsDirty: mocks.fileStoreState.setIsDirty,
        setLastSavedAt: mocks.fileStoreState.setLastSavedAt,
        setLastSavedContent: mocks.fileStoreState.setLastSavedContent,
        setSaving: mocks.fileStoreState.setSaving,
      }),
    );

    await act(async () => {
      await result.current(true);
    });

    expect(createFile).not.toHaveBeenCalled();
  });

  it("Web 本地文件夹模式空目录未建档按 Ctrl+S 时自动创建文件落盘", async () => {
    const writeFile = vi.fn(async () => {});
    const adapter = {
      type: "filesystem",
      name: "FS",
      ready: true,
      init: vi.fn(),
      listFiles: vi.fn(async () => []),
      readFile: vi.fn(async () => ""),
      writeFile,
      deleteFile: vi.fn(),
      renameFile: vi.fn(),
      exists: vi.fn(async (p: string) => p === "草稿标题.md"),
    } as unknown as StorageAdapter;
    mocks.editorStoreState.markdown = "草稿标题\n第二行";

    const { result } = renderHook(() =>
      useActiveFilePersistence({
        adapter,
        desktop: null,
        storageReady: true,
        storageType: "filesystem",
        workspacePath: "本地文件夹",
        refreshFiles: vi.fn(async () => {}),
        resolveAvailableFilePath: vi.fn(async () => ({
          fileName: "草稿标题 (1).md",
          filePath: "草稿标题 (1).md",
        })),
        setCurrentFile: mocks.fileStoreState.setCurrentFile,
        setIsDirty: mocks.fileStoreState.setIsDirty,
        setLastSavedAt: mocks.fileStoreState.setLastSavedAt,
        setLastSavedContent: mocks.fileStoreState.setLastSavedContent,
        setSaving: mocks.fileStoreState.setSaving,
      }),
    );

    let saved = false;
    await act(async () => {
      saved = await result.current(true);
    });

    expect(saved).toBe(true);
    expect(writeFile).toHaveBeenCalledWith(
      "草稿标题 (1).md",
      expect.stringContaining("草稿标题\n第二行"),
    );
    expect(mocks.fileStoreState.currentFile).toMatchObject({
      name: "草稿标题 (1).md",
      path: "草稿标题 (1).md",
    });
  });

  it("桌面端建档失败时返回 false 并提示错误", async () => {
    const createFile = vi.fn(async () => ({
      success: false,
      error: "磁盘只读",
    }));
    mocks.editorStoreState.markdown = "# 写不进去";

    const { result } = renderHook(() =>
      useActiveFilePersistence({
        adapter: null,
        desktop: { fs: { createFile } } as never,
        storageReady: false,
        storageType: "indexeddb",
        workspacePath: "/ws",
        refreshFiles: vi.fn(async () => {}),
        resolveAvailableFilePath: vi.fn(async (_dir, fileName) => ({
          fileName,
          filePath: fileName,
        })),
        setCurrentFile: mocks.fileStoreState.setCurrentFile,
        setIsDirty: mocks.fileStoreState.setIsDirty,
        setLastSavedAt: mocks.fileStoreState.setLastSavedAt,
        setLastSavedContent: mocks.fileStoreState.setLastSavedContent,
        setSaving: mocks.fileStoreState.setSaving,
      }),
    );

    let saved = true;
    await act(async () => {
      saved = await result.current(true);
    });

    expect(saved).toBe(false);
    expect(mocks.fileStoreState.currentFile).toBeNull();
    expect(mocks.toast.error).toHaveBeenCalledWith("保存失败: 磁盘只读");
  });

  it("桌面端启动恢复工作区时保留 LAST_FILE_KEY 并优先打开上次文章", async () => {
    localStorageMock.store.set(WORKSPACE_KEY, "/ws");
    localStorageMock.store.set(LAST_FILE_KEY, "/ws/b.md");
    mocks.fileStoreState.workspacePath = null;

    const readFile = vi.fn(async (filePath: string) => ({
      success: true,
      content: `---\ntheme: default\ntitle: "B"\n---\n\n内容 ${filePath}`,
    }));
    Object.defineProperty(window, "wemdDesktop", {
      value: {
        fs: {
          setWorkspace: vi.fn(async () => ({ success: true, path: "/ws" })),
          listFiles: vi.fn(async () => ({
            success: true,
            files: [
              {
                name: "a.md",
                path: "/ws/a.md",
                createdAt: "2026-01-01T00:00:00Z",
                updatedAt: "2026-01-02T00:00:00Z",
              },
              {
                name: "b.md",
                path: "/ws/b.md",
                createdAt: "2026-01-01T00:00:00Z",
                updatedAt: "2026-01-01T00:00:00Z",
              },
            ],
          })),
          readFile,
        },
      },
      configurable: true,
    });

    renderHook(() => useFileSystem({ enableEffects: true }));
    const effectsArgs = mocks.useFileSystemEffectsMock.mock.calls[0]?.[0];

    await act(async () => {
      await effectsArgs.loadWorkspace("/ws");
    });

    expect(localStorageMock.removeItem).not.toHaveBeenCalledWith(LAST_FILE_KEY);
    expect(readFile).toHaveBeenCalledWith("/ws/b.md");
    expect(mocks.fileStoreState.currentFile?.path).toBe("/ws/b.md");
  });

  it("桌面端切换到不同工作区时清理 LAST_FILE_KEY 并打开新工作区首篇", async () => {
    localStorageMock.store.set(WORKSPACE_KEY, "/ws-old");
    localStorageMock.store.set(LAST_FILE_KEY, "/ws-old/old.md");
    mocks.fileStoreState.workspacePath = "/ws-old";

    const readFile = vi.fn(async (filePath: string) => ({
      success: true,
      content: `---\ntheme: default\ntitle: "First"\n---\n\n${filePath}`,
    }));
    Object.defineProperty(window, "wemdDesktop", {
      value: {
        fs: {
          setWorkspace: vi.fn(async () => ({ success: true, path: "/ws-new" })),
          listFiles: vi.fn(async () => ({
            success: true,
            files: [
              {
                name: "first.md",
                path: "/ws-new/first.md",
                createdAt: "2026-01-01T00:00:00Z",
                updatedAt: "2026-01-02T00:00:00Z",
              },
            ],
          })),
          readFile,
        },
      },
      configurable: true,
    });

    renderHook(() => useFileSystem({ enableEffects: true }));
    const effectsArgs = mocks.useFileSystemEffectsMock.mock.calls[0]?.[0];

    await act(async () => {
      await effectsArgs.loadWorkspace("/ws-new");
    });

    expect(localStorageMock.removeItem).toHaveBeenCalledWith(LAST_FILE_KEY);
    expect(readFile).toHaveBeenCalledWith("/ws-new/first.md");
    expect(mocks.fileStoreState.currentFile?.path).toBe("/ws-new/first.md");
  });
});
