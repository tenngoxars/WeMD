import { useCallback, useRef } from "react";
import toast from "react-hot-toast";
import type { StorageAdapter } from "../storage/StorageAdapter";
import type { StorageType } from "../storage/types";
import type { FileItem } from "../store/fileTypes";
import { useEditorStore } from "../store/editorStore";
import { useFileStore } from "../store/fileStore";
import { useThemeStore } from "../store/themeStore";
import { normalizeMarkdownFileName, resolveFileTitle } from "../utils/fileName";
import {
  applyMarkdownFileMeta,
  buildMarkdownFileContent,
  stripMarkdownExtension,
} from "../utils/markdownFileMeta";
import { LAST_FILE_KEY, type DesktopFsBridge } from "./useFileSystemHelpers";

interface ActiveFileSnapshot {
  file: FileItem;
  markdown: string;
  theme: string;
  themeName: string;
  content: string;
}

interface UseActiveFilePersistenceOptions {
  adapter: StorageAdapter | null;
  desktop: DesktopFsBridge | null;
  storageReady: boolean;
  storageType: StorageType;
  workspacePath: string | null;
  refreshFiles: (dir?: string) => Promise<void>;
  resolveAvailableFilePath: (
    folderPath: string | undefined,
    fileName: string,
  ) => Promise<{ fileName: string; filePath: string }>;
  setCurrentFile: ReturnType<typeof useFileStore.getState>["setCurrentFile"];
  setIsDirty: ReturnType<typeof useFileStore.getState>["setIsDirty"];
  setLastSavedAt: ReturnType<typeof useFileStore.getState>["setLastSavedAt"];
  setLastSavedContent: ReturnType<
    typeof useFileStore.getState
  >["setLastSavedContent"];
  setSaving: ReturnType<typeof useFileStore.getState>["setSaving"];
}

const MAX_CURRENT_SAVE_ATTEMPTS = 2;

function deriveDraftTitle(markdown: string): string {
  const trimmed = markdown.trim();
  if (!trimmed) return "新文章";
  const headingMatch = trimmed.match(/^(#+)\s*(.+)$/m);
  if (headingMatch) {
    return headingMatch[2].trim().slice(0, 50) || "新文章";
  }
  const firstLine = trimmed.split(/\r?\n/).find((line) => line.trim());
  return firstLine ? firstLine.trim().slice(0, 50) : "新文章";
}

export function useActiveFilePersistence({
  adapter,
  desktop,
  storageReady,
  storageType,
  workspacePath,
  refreshFiles,
  resolveAvailableFilePath,
  setCurrentFile,
  setIsDirty,
  setLastSavedAt,
  setLastSavedContent,
  setSaving,
}: UseActiveFilePersistenceOptions) {
  const saveQueueRef = useRef<Promise<void>>(Promise.resolve());

  const createActiveFileSnapshot =
    useCallback((): ActiveFileSnapshot | null => {
      const activeFile = useFileStore.getState().currentFile;
      if (!activeFile) return null;

      const { markdown } = useEditorStore.getState();
      const { themeId, themeName } = useThemeStore.getState();
      const baseContent = useFileStore.getState().lastSavedContent;
      return {
        file: activeFile,
        markdown,
        theme: themeId,
        themeName,
        content: applyMarkdownFileMeta(baseContent, {
          body: markdown,
          theme: themeId,
          themeName,
          title: activeFile.title || stripMarkdownExtension(activeFile.name),
        }),
      };
    }, []);

  const isActiveFileSnapshotCurrent = useCallback(
    (snapshot: ActiveFileSnapshot): boolean => {
      const activeFile = useFileStore.getState().currentFile;
      const { markdown } = useEditorStore.getState();
      const { themeId, themeName } = useThemeStore.getState();
      return (
        activeFile?.path === snapshot.file.path &&
        activeFile.name === snapshot.file.name &&
        activeFile.title === snapshot.file.title &&
        markdown === snapshot.markdown &&
        themeId === snapshot.theme &&
        themeName === snapshot.themeName
      );
    },
    [],
  );

  const persistUnboundDraft = useCallback(
    async (
      showToast: boolean,
    ): Promise<{ saved: boolean; shouldRetry: boolean }> => {
      const storeState = useFileStore.getState();
      const activeWorkspacePath =
        storeState.workspacePath !== undefined
          ? storeState.workspacePath
          : workspacePath;
      const inDesktopWorkspace = Boolean(desktop && activeWorkspacePath);
      const inWebFsWorkspace = Boolean(
        !desktop && adapter && storageReady && storageType === "filesystem",
      );
      if (!inDesktopWorkspace && !inWebFsWorkspace) {
        return { saved: true, shouldRetry: false };
      }

      const { markdown } = useEditorStore.getState();
      if (!markdown.trim()) {
        setIsDirty(false);
        if (showToast) {
          toast("当前未打开文章且内容为空，请先新建文章或输入内容", {
            icon: "ℹ️",
          });
        }
        return { saved: true, shouldRetry: false };
      }

      const title = deriveDraftTitle(markdown);
      const fileName = normalizeMarkdownFileName(title, { fallback: "新文章" });
      const { themeId, themeName } = useThemeStore.getState();
      const fullContent = buildMarkdownFileContent({
        body: markdown,
        theme: themeId,
        themeName,
        title,
      });

      let createdName = fileName;
      let createdPath = "";
      try {
        if (desktop) {
          const result = await desktop.fs.createFile({
            filename: fileName,
            content: fullContent,
          });
          if (!result.success || !result.filePath) {
            const createError =
              "error" in result && typeof result.error === "string"
                ? result.error
                : undefined;
            toast.error("保存失败: " + (createError || "无法创建文件"));
            return { saved: false, shouldRetry: false };
          }
          createdName = result.filename || fileName;
          createdPath = result.filePath;
        } else if (adapter && storageReady) {
          const available = await resolveAvailableFilePath(undefined, fileName);
          await adapter.writeFile(available.filePath, fullContent);
          createdName = available.fileName;
          createdPath = available.filePath;
        } else {
          toast.error("保存失败: 存储尚未就绪");
          return { saved: false, shouldRetry: false };
        }
      } catch (error: unknown) {
        const errorMessage =
          error instanceof Error ? error.message : String(error);
        toast.error("保存失败: " + errorMessage);
        return { saved: false, shouldRetry: false };
      }

      const createdFile: FileItem = {
        name: createdName,
        path: createdPath,
        createdAt: new Date(),
        updatedAt: new Date(),
        size: fullContent.length,
        title: resolveFileTitle(createdName, title),
        themeName,
      };
      setCurrentFile(createdFile);
      setLastSavedContent(fullContent);
      setLastSavedAt(new Date());
      try {
        window.localStorage?.setItem?.(LAST_FILE_KEY, createdFile.path);
      } catch {
        /* 浏览器禁用存储时不影响文件落盘 */
      }
      try {
        await refreshFiles();
      } catch {
        /* 文件已落盘，列表刷新失败不覆盖保存结果 */
      }

      const latestMarkdown = useEditorStore.getState().markdown;
      const latestTheme = useThemeStore.getState();
      const isCurrent =
        latestMarkdown === markdown &&
        latestTheme.themeId === themeId &&
        latestTheme.themeName === themeName;
      setIsDirty(!isCurrent);
      if (isCurrent && showToast) {
        toast.success(`已创建并保存「${createdFile.name}」`);
      }
      return { saved: true, shouldRetry: !isCurrent };
    },
    [
      adapter,
      desktop,
      refreshFiles,
      resolveAvailableFilePath,
      setCurrentFile,
      setIsDirty,
      setLastSavedAt,
      setLastSavedContent,
      storageReady,
      storageType,
      workspacePath,
    ],
  );

  const persistActiveFileNow = useCallback(
    async (showToast = false, ensureCurrent = false): Promise<boolean> => {
      setSaving(true);
      try {
        const attemptCount = ensureCurrent ? MAX_CURRENT_SAVE_ATTEMPTS : 1;
        for (let attempt = 0; attempt < attemptCount; attempt += 1) {
          const snapshot = createActiveFileSnapshot();
          if (!snapshot) {
            const draftResult = await persistUnboundDraft(showToast);
            if (!draftResult.saved) return false;
            if (!draftResult.shouldRetry || !ensureCurrent) return true;
            continue;
          }

          if (snapshot.content === useFileStore.getState().lastSavedContent) {
            const isCurrent = isActiveFileSnapshotCurrent(snapshot);
            setIsDirty(!isCurrent);
            if (isCurrent && showToast) toast.success("内容无变化");
            if (isCurrent || !ensureCurrent) return true;
            continue;
          }

          let success = false;
          let errorMessage = "";
          try {
            if (desktop) {
              const result = await desktop.fs.saveFile({
                filePath: snapshot.file.path,
                content: snapshot.content,
              });
              if (result.success) success = true;
              else errorMessage = result.error || "Unknown error";
            } else if (adapter && storageReady) {
              await adapter.writeFile(snapshot.file.path, snapshot.content);
              success = true;
            } else {
              errorMessage = "存储尚未就绪";
            }
          } catch (error: unknown) {
            errorMessage =
              error instanceof Error ? error.message : String(error);
          }

          if (!success) {
            toast.error("保存失败: " + errorMessage);
            return false;
          }

          setLastSavedContent(snapshot.content);
          setLastSavedAt(new Date());
          const isCurrent = isActiveFileSnapshotCurrent(snapshot);
          setIsDirty(!isCurrent);
          if (isCurrent) {
            if (showToast) toast.success("已保存");
            return true;
          }
          if (!ensureCurrent) return true;
        }

        toast.error("文章内容仍在变化，请稍后重试");
        return false;
      } catch (error: unknown) {
        const errorMessage =
          error instanceof Error ? error.message : String(error);
        toast.error("保存失败: " + errorMessage);
        return false;
      } finally {
        setSaving(false);
      }
    },
    [
      adapter,
      createActiveFileSnapshot,
      desktop,
      isActiveFileSnapshotCurrent,
      persistUnboundDraft,
      setIsDirty,
      setLastSavedAt,
      setLastSavedContent,
      setSaving,
      storageReady,
    ],
  );

  return useCallback(
    (showToast = false, ensureCurrent = false): Promise<boolean> => {
      const task = saveQueueRef.current.then(() =>
        persistActiveFileNow(showToast, ensureCurrent),
      );
      saveQueueRef.current = task.then(
        () => undefined,
        () => undefined,
      );
      return task;
    },
    [persistActiveFileNow],
  );
}
