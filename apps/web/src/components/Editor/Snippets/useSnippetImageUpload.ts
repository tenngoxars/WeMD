import { useState, type RefObject } from "react";
import toast from "react-hot-toast";
import { useSnippetStore } from "../../../store/snippetStore";
import { uploadEditorImage } from "../../../services/image/imageUploadFlow";
import {
  WECHAT_IMAGE_MAX_SIZE_BYTES,
  formatImageSize,
} from "../../../services/image/autoCompressImage";
import type { SnippetCodeEditorHandle } from "./SnippetCodeEditor";

interface Options {
  openRef: RefObject<boolean>;
  selectedIdRef: RefObject<string | null>;
  codeEditorRef: RefObject<SnippetCodeEditorHandle | null>;
}

/** 片段图片上传：返回后重读 store 中的目标片段，避免覆盖并发输入或写错片段 */
export function useSnippetImageUpload({
  openRef,
  selectedIdRef,
  codeEditorRef,
}: Options) {
  const [uploadingImage, setUploadingImage] = useState(false);

  const uploadSnippetImage = async (targetId: string, file: File) => {
    if (!file.type.startsWith("image/")) {
      toast.error("请选择图片文件");
      return;
    }

    setUploadingImage(true);
    const loadingId = toast.loading(
      file.size > WECHAT_IMAGE_MAX_SIZE_BYTES
        ? "正在压缩并上传图片..."
        : "正在上传图片...",
    );

    try {
      const res = await uploadEditorImage(file, {
        compressionOptions: { maxSizeBytes: WECHAT_IMAGE_MAX_SIZE_BYTES },
      });
      const baseName = file.name.replace(/\.[^/.]+$/, "").trim();
      const markdownImg = `![${baseName}](${res.url})`;

      const store = useSnippetStore.getState();
      const latest = store.snippets.find((item) => item.id === targetId);
      if (!latest) {
        toast("原片段已删除，图片已上传至图床");
        return;
      }

      const isActive =
        Boolean(openRef.current) && selectedIdRef.current === targetId;
      const isEmpty = !latest.content.trim();
      const autoName =
        isEmpty &&
        baseName &&
        (!latest.name.trim() ||
          latest.name === "未命名片段" ||
          latest.name === "新片段");

      if (isEmpty) {
        store.updateSnippet(targetId, {
          content: markdownImg,
          ...(autoName ? { name: baseName } : {}),
        });
      } else if (isActive && codeEditorRef.current) {
        codeEditorRef.current.insertAtCursor(markdownImg);
      } else {
        const sep = latest.content.endsWith("\n") ? "" : "\n";
        store.updateSnippet(targetId, {
          content: `${latest.content}${sep}${markdownImg}`,
        });
      }

      toast.success(
        res.compressed
          ? `图片上传成功（已压缩 ${formatImageSize(res.originalSize)} -> ${formatImageSize(res.finalSize)}）`
          : isActive
            ? "图片已上传并插入片段"
            : `图片已上传并追加到「${latest.name}」`,
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "图片上传失败");
    } finally {
      toast.dismiss(loadingId);
      setUploadingImage(false);
    }
  };

  return { uploadingImage, uploadSnippetImage };
}
