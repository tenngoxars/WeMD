import { useEffect, useRef } from "react";
import toast from "react-hot-toast";
import type { StorageAdapter } from "../storage/StorageAdapter";
import type { StorageType } from "../storage/types";
import { useEditorStore } from "../store/editorStore";
import { useFileStore } from "../store/fileStore";
import { useThemeStore } from "../store/themeStore";
import {
  applyMarkdownFileMeta,
  stripMarkdownExtension,
} from "../utils/markdownFileMeta";
import {
  flattenFiles,
  LAST_FILE_KEY,
  WORKSPACE_KEY,
  type DesktopFsBridge,
} from "./useFileSystemHelpers";

interface UseFileSystemEffectsParams {
  enabled: boolean;
  desktop: DesktopFsBridge | null;
  adapter: StorageAdapter | null;
  storageReady: boolean;
  storageType: StorageType;
  workspacePath?: string | null;
  currentFile: ReturnType<typeof useFileStore.getState>["currentFile"];
  markdown: string;
  theme: string;
  themeName: string;
  isRestoring: boolean;
  isDirty: boolean;
  isLoading: boolean;
  lastSavedContent: string;
  loadWorkspace: (path: string) => Promise<void>;
  refreshFiles: (dir?: string) => Promise<void>;
  openFile: (
    file: NonNullable<ReturnType<typeof useFileStore.getState>["currentFile"]>,
  ) => Promise<void>;
  createFile: (folderPath?: string) => Promise<void>;
  saveFile: (showToast?: boolean) => Promise<void>;
  persistActiveFile?: (
    showToast?: boolean,
    ensureCurrent?: boolean,
  ) => Promise<boolean>;
  selectWorkspace: () => Promise<void>;
  setCurrentFile: ReturnType<typeof useFileStore.getState>["setCurrentFile"];
  setMarkdown: (value: string) => void;
  setIsDirty: ReturnType<typeof useFileStore.getState>["setIsDirty"];
  setLastSavedContent: ReturnType<
    typeof useFileStore.getState
  >["setLastSavedContent"];
  setLoading: ReturnType<typeof useFileStore.getState>["setLoading"];
  setWorkspacePath: ReturnType<
    typeof useFileStore.getState
  >["setWorkspacePath"];
}

const getBrowserStorage = (): Storage | null => {
  if (typeof window === "undefined") return null;
  try {
    const storage = window.localStorage as Partial<Storage> | null;
    if (!storage) return null;
    if (typeof storage.getItem !== "function") return null;
    if (typeof storage.setItem !== "function") return null;
    if (typeof storage.removeItem !== "function") return null;
    return storage as Storage;
  } catch {
    return null;
  }
};

export function useFileSystemEffects({
  enabled,
  desktop,
  adapter,
  storageReady,
  storageType,
  workspacePath = null,
  currentFile,
  markdown,
  theme,
  themeName,
  isRestoring,
  isDirty,
  isLoading,
  lastSavedContent,
  loadWorkspace,
  refreshFiles,
  openFile,
  createFile,
  saveFile,
  persistActiveFile,
  selectWorkspace,
  setCurrentFile,
  setMarkdown,
  setIsDirty,
  setLastSavedContent,
  setLoading,
  setWorkspacePath,
}: UseFileSystemEffectsParams) {
  const createFileRef = useRef(createFile);
  const saveFileRef = useRef(saveFile);
  const persistActiveFileRef = useRef(persistActiveFile);
  const selectWorkspaceRef = useRef(selectWorkspace);
  const refreshFilesRef = useRef(refreshFiles);
  const workspacePathRef = useRef(workspacePath);
  const focusRefreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    createFileRef.current = createFile;
  }, [createFile]);

  useEffect(() => {
    saveFileRef.current = saveFile;
  }, [saveFile]);

  useEffect(() => {
    persistActiveFileRef.current = persistActiveFile;
  }, [persistActiveFile]);

  useEffect(() => {
    selectWorkspaceRef.current = selectWorkspace;
  }, [selectWorkspace]);

  useEffect(() => {
    refreshFilesRef.current = refreshFiles;
  }, [refreshFiles]);

  useEffect(() => {
    workspacePathRef.current = workspacePath;
  }, [workspacePath]);

  useEffect(() => {
    if (!enabled) return;
    const storage = getBrowserStorage();
    if (desktop) {
      const saved = storage?.getItem?.(WORKSPACE_KEY);
      if (saved) {
        void loadWorkspace(saved);
      }
      return;
    }

    setCurrentFile(null);
    setMarkdown("");
    const themeState = useThemeStore.getState();
    themeState.selectTheme(themeState.getDefaultTheme?.().id ?? "default");
    setIsDirty(false);
    setLastSavedContent("");

    if (storageReady && storageType === "filesystem") {
      setLoading(true);
      void (async () => {
        try {
          await refreshFiles();
          const lastPath = storage?.getItem?.(LAST_FILE_KEY);
          const { files: currentFiles } = useFileStore.getState();
          const flat = flattenFiles(currentFiles);
          if (flat.length > 0) {
            const target = lastPath
              ? flat.find((file) => file.path === lastPath) || flat[0]
              : flat[0];
            if (target) {
              await openFile(target);
            }
          }
        } finally {
          setLoading(false);
        }
      })();

      const folderName =
        storageType === "filesystem" &&
        (adapter as unknown as { directoryName?: string } | null)?.directoryName
          ? (adapter as unknown as { directoryName: string }).directoryName
          : "本地文件夹";
      setWorkspacePath(folderName);
      return;
    }

    if (storageReady && storageType === "indexeddb") {
      setWorkspacePath("浏览器存储");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, desktop, storageReady, storageType]);

  useEffect(() => {
    if (!enabled) return;
    if (!desktop) return;
    const handler = desktop.fs.onRefresh(() => {
      void refreshFiles();
    });
    return () => {
      desktop.fs.removeRefreshListener(handler);
    };
  }, [enabled, refreshFiles, desktop]);

  useEffect(() => {
    if (!enabled) return;
    if (!desktop) return;
    desktop.fs.onMenuNewFile(() => {
      void createFileRef.current();
    });
    desktop.fs.onMenuSave(() => {
      void saveFileRef.current();
    });
    desktop.fs.onMenuSwitchWorkspace(() => {
      void selectWorkspaceRef.current();
    });

    return () => {
      desktop.fs.removeAllListeners();
    };
  }, [enabled, desktop]);

  useEffect(() => {
    if (!enabled) return;
    if (desktop) return;
    if (!adapter || !storageReady || storageType !== "filesystem") return;

    const scheduleRefresh = () => {
      if (isLoading) return;
      if (focusRefreshTimer.current) clearTimeout(focusRefreshTimer.current);
      focusRefreshTimer.current = setTimeout(() => {
        focusRefreshTimer.current = null;
        if (isLoading) return;
        void refreshFilesRef.current();
      }, 500);
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        scheduleRefresh();
      }
    };

    window.addEventListener("focus", scheduleRefresh);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      window.removeEventListener("focus", scheduleRefresh);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      if (focusRefreshTimer.current) {
        clearTimeout(focusRefreshTimer.current);
        focusRefreshTimer.current = null;
      }
    };
  }, [enabled, desktop, adapter, storageReady, storageType, isLoading]);

  // 桌面端关窗前守卫：存在未保存改动或未建档非空草稿时先落盘再放行关闭
  useEffect(() => {
    if (!enabled || !desktop) return;
    const onCloseRequested = (
      desktop as DesktopFsBridge & {
        window?: {
          onCloseRequested?: (
            callback: () => Promise<boolean> | boolean,
          ) => () => void;
        };
      }
    ).window?.onCloseRequested;
    if (!onCloseRequested) return;

    return onCloseRequested(async () => {
      const storeState = useFileStore.getState();
      const activeWorkspace =
        storeState.workspacePath !== undefined
          ? storeState.workspacePath
          : workspacePathRef.current;
      if (!activeWorkspace) return true;

      const { currentFile: activeFile, isDirty: dirty } = storeState;
      const { markdown: currentMarkdown } = useEditorStore.getState();
      const hasUnsavedDraft = !activeFile && currentMarkdown.trim().length > 0;
      if (!dirty && !hasUnsavedDraft && !activeFile) {
        return true;
      }

      if (!persistActiveFileRef.current) return true;
      const saved = await persistActiveFileRef.current(false, true);
      if (!saved) {
        toast.error("未能保存当前文章，已取消关闭窗口");
        return false;
      }
      return true;
    });
  }, [enabled, desktop]);

  useEffect(() => {
    if (!enabled) return;
    if (isRestoring || isLoading) return;

    const isFileWorkspaceReady = Boolean(
      desktop
        ? workspacePath
        : adapter && storageReady && storageType === "filesystem",
    );
    if (!isFileWorkspaceReady) return;

    if (!currentFile) {
      if (markdown.trim().length === 0) {
        if (isDirty) setIsDirty(false);
        return;
      }
      if (!isDirty) {
        setIsDirty(true);
        return;
      }
      const timer = setTimeout(() => {
        const state = useFileStore.getState();
        if (
          state.isDirty &&
          !state.isRestoring &&
          !state.isLoading &&
          !state.currentFile &&
          useEditorStore.getState().markdown.trim().length > 0
        ) {
          void saveFileRef.current();
        }
      }, 3000);
      return () => clearTimeout(timer);
    }

    const { themeId: currentTheme, themeName: currentThemeName } =
      useThemeStore.getState();
    const fullContent = applyMarkdownFileMeta(lastSavedContent, {
      body: markdown,
      theme: currentTheme,
      themeName: currentThemeName,
      title: currentFile.title || stripMarkdownExtension(currentFile.name),
    });

    if (fullContent !== lastSavedContent) {
      if (!isDirty) setIsDirty(true);
    } else if (isDirty) {
      setIsDirty(false);
      return;
    }
    if (!isDirty) return;

    const timer = setTimeout(() => {
      const currentIsRestoring = useFileStore.getState().isRestoring;
      const currentIsDirty = useFileStore.getState().isDirty;
      if (currentIsDirty && !currentIsRestoring) {
        void saveFileRef.current();
      }
    }, 3000);

    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    markdown,
    theme,
    themeName,
    currentFile,
    desktop,
    adapter,
    storageReady,
    storageType,
    workspacePath,
    isRestoring,
    isLoading,
    isDirty,
    lastSavedContent,
    enabled,
  ]);
}
