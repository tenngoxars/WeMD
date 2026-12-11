import { useDeferredValue, useMemo } from "react";
import toast from "react-hot-toast";
import { create } from "zustand";
import { getDesktop, platform } from "../lib/platformAdapter";
import { getStoredImageHostConfig } from "../services/image/imageUploadFlow";
import {
  applyLocalImageReplacements,
  collectLocalImageRefs,
  uploadLocalImagesInMarkdown,
} from "../services/image/localImageUploadService";
import { useEditorStore } from "../store/editorStore";
import { useFileStore } from "../store/fileStore";
import { dirnameOf } from "../utils/localImageResolver";

// 官方图床按单 IP 限流（10 秒 ≤ 8 张、60 秒 ≤ 25 张），逐张之间留出间隔
export const OFFICIAL_IMAGE_UPLOAD_INTERVAL_MS = 2500;

export interface LocalImageUploadProgress {
  done: number;
  total: number;
}

export interface UseLocalImageUploadOptions {
  saveFile?: (showToast?: boolean) => Promise<void>;
}

// 批量上传状态提升到模块 store，避免上传期间编辑器临时重建（如取消工作区切换）丢失进度或并发重入
interface LocalImageUploadTaskState {
  uploadingLocalImages: boolean;
  uploadProgress: LocalImageUploadProgress | null;
}

const useLocalImageUploadTaskStore = create<LocalImageUploadTaskState>(() => ({
  uploadingLocalImages: false,
  uploadProgress: null,
}));

/**
 * 一键上传当前文档中的本地图片到图床，并把 Markdown 源文中的本地路径替换为在线链接。
 * 仅桌面端工作区模式（打开了本地文件）下可用。
 */
export function useLocalImageUpload(options: UseLocalImageUploadOptions = {}) {
  const { saveFile } = options;
  const uploadingLocalImages = useLocalImageUploadTaskStore(
    (state) => state.uploadingLocalImages,
  );
  const uploadProgress = useLocalImageUploadTaskStore(
    (state) => state.uploadProgress,
  );
  const currentFilePath = useFileStore((state) => state.currentFile?.path);
  const isDesktopEnv = platform.isDesktop;
  const canUploadLocalImages = isDesktopEnv && !!currentFilePath;
  // 非桌面端、未打开本地文件或正文不含图片语法时返回空串，避免无关场景触发 useDeferredValue 额外渲染
  const scanSource = useEditorStore((state) =>
    canUploadLocalImages && state.markdown.includes("![") ? state.markdown : "",
  );
  const deferredMarkdown = useDeferredValue(scanSource);

  const localImageCount = useMemo(() => {
    if (!scanSource || !currentFilePath || !deferredMarkdown) return 0;
    return collectLocalImageRefs(deferredMarkdown, dirnameOf(currentFilePath))
      .length;
  }, [scanSource, currentFilePath, deferredMarkdown]);

  const uploadLocalImages = async () => {
    const desktop = getDesktop();
    const file = useFileStore.getState().currentFile;
    if (
      !desktop ||
      !file ||
      useLocalImageUploadTaskStore.getState().uploadingLocalImages
    ) {
      return;
    }

    const { markdown: currentMarkdown, setMarkdown } =
      useEditorStore.getState();
    const baseDir = dirnameOf(file.path);
    const isOfficialHost = getStoredImageHostConfig().type === "official";
    // 只有官方图床限流，自有图床不额外等待
    const minIntervalMs = isOfficialHost
      ? OFFICIAL_IMAGE_UPLOAD_INTERVAL_MS
      : 0;

    useLocalImageUploadTaskStore.setState({
      uploadingLocalImages: true,
      uploadProgress: null,
    });
    const loadingToastId = toast.loading("正在上传本地图片...");
    try {
      const result = await uploadLocalImagesInMarkdown(
        currentMarkdown,
        baseDir,
        {
          minIntervalMs,
          onProgress: (done, total) => {
            if (total === 0) return;
            useLocalImageUploadTaskStore.setState({
              uploadProgress: { done, total },
            });
            toast.loading(`正在上传本地图片 (${done}/${total})...`, {
              id: loadingToastId,
            });
          },
        },
      );
      if (result.uploaded === 0 && result.failed.length === 0) {
        toast("未发现本地图片", { icon: "ℹ️" });
        return;
      }

      if (
        result.uploaded > 0 &&
        useFileStore.getState().currentFile?.path === file.path
      ) {
        // 上传期间用户可能在当前文章里继续输入，基于最新正文重放替换，
        // 避免用上传开始时的快照覆盖掉这几秒里新写的内容
        const latest = useEditorStore.getState().markdown;
        const next = applyLocalImageReplacements(
          latest,
          baseDir,
          result.replacements,
        );
        if (next !== latest) {
          setMarkdown(next);
          await saveFile?.();
        }
      }

      if (result.rateLimited) {
        const pending = result.failed.length + result.skipped;
        const hostLabel = isOfficialHost ? "官方图床" : "图床";
        toast.error(
          `${hostLabel}提示请求过于频繁，已上传 ${result.uploaded} 张，剩余 ${pending} 张未上传，请稍后再试`,
        );
      } else if (result.failed.length > 0) {
        toast.error(
          `已上传 ${result.uploaded} 张图片，${result.failed.length} 张失败：${result.failed
            .map((item) => `${item.src}（${item.reason}）`)
            .join("；")}`,
        );
      } else {
        toast.success(`已上传 ${result.uploaded} 张图片`);
      }
    } catch (error) {
      console.error("本地图片上传失败:", error);
      toast.error(error instanceof Error ? error.message : "本地图片上传失败");
    } finally {
      toast.dismiss(loadingToastId);
      useLocalImageUploadTaskStore.setState({
        uploadingLocalImages: false,
        uploadProgress: null,
      });
    }
  };

  return {
    isDesktopEnv,
    canUploadLocalImages,
    localImageCount,
    uploadingLocalImages,
    uploadProgress,
    uploadLocalImages,
  };
}
