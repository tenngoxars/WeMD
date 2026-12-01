import { useState } from "react";
import toast from "react-hot-toast";
import { getDesktop, platform } from "../lib/platformAdapter";
import { uploadLocalImagesInMarkdown } from "../services/image/localImageUploadService";
import { useEditorStore } from "../store/editorStore";
import { useFileStore } from "../store/fileStore";
import { dirnameOf } from "../utils/localImageResolver";

export interface UseLocalImageUploadOptions {
  saveFile?: (showToast?: boolean) => Promise<void>;
}

/**
 * 一键上传当前文档中的本地图片到图床，并把 Markdown 源文中的本地路径替换为在线链接。
 * 仅桌面端工作区模式（打开了本地文件）下可用。
 */
export function useLocalImageUpload(options: UseLocalImageUploadOptions = {}) {
  const { saveFile } = options;
  const [uploadingLocalImages, setUploadingLocalImages] = useState(false);
  const currentFilePath = useFileStore((state) => state.currentFile?.path);
  const isDesktopEnv = platform.isDesktop;
  const canUploadLocalImages = isDesktopEnv && !!currentFilePath;

  const uploadLocalImages = async () => {
    const desktop = getDesktop();
    const file = useFileStore.getState().currentFile;
    if (!desktop || !file || uploadingLocalImages) return;

    const { markdown, setMarkdown } = useEditorStore.getState();
    const baseDir = dirnameOf(file.path);

    setUploadingLocalImages(true);
    const loadingToastId = toast.loading("正在上传本地图片...");
    try {
      const result = await uploadLocalImagesInMarkdown(markdown, baseDir);
      if (result.uploaded === 0 && result.failed.length === 0) {
        toast("未发现本地图片", { icon: "ℹ️" });
        return;
      }

      if (result.uploaded > 0) {
        if (useFileStore.getState().currentFile?.path === file.path) {
          setMarkdown(result.markdown);
          await saveFile?.();
        }
      }

      if (result.failed.length > 0) {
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
      setUploadingLocalImages(false);
    }
  };

  return {
    isDesktopEnv,
    canUploadLocalImages,
    uploadingLocalImages,
    uploadLocalImages,
  };
}
