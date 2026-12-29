/**
 * 文章导出为长图：复用复制链路的最终 HTML，按手机宽度排版后截图为 PNG。
 * 支持单张长图与按内容边界智能分割，分割时每张独立渲染以保持清晰度。
 */

import { getFontEmbedCSS, toCanvas } from "html-to-image";
import { zip } from "fflate";
import toast from "react-hot-toast";
import { renderWechatContainer } from "./wechatCopyService";
import { getExportFontEmbedCss } from "./exportFonts";
import { applyLightRootVars } from "./inlineStyleVarResolver";
import { applyJustifiedImageRows } from "./imageLayoutJustify";
import { expandSvgMotionsForLongImage } from "./svgMotionExport";
import {
  computeSplitPages,
  packSplitPages,
  type SplitPage,
} from "./longImageSplit";
import {
  IMAGE_PLACEHOLDER,
  canvasToPng,
  downloadBlob,
  drawImages,
  loadImages,
  releaseImages,
  resolveBackgroundColor,
  takeOutImages,
  type ImageSlot,
  type LoadedImages,
} from "./longImageCanvas";

export { computeSplitPages, packSplitPages, type SplitPage };

const DEFAULT_WIDTH = 375;
const PREFERRED_PIXEL_RATIO = 2;
const DEFAULT_SPLIT_MAX_HEIGHT = 2000;
// 取 iOS Safari 画布面积上限这一最保守值，桌面端超长文章也会降倍率
const MAX_CANVAS_AREA = 16_777_216;
// html-to-image 默认会把超过 16384 像素的边等比缩小，这里与它保持一致
const MAX_CANVAS_SIDE = 16_384;

export interface LongImageExportOptions {
  showMacBar?: boolean;
  fontFamily?: string;
  fontFallback?: string;
  fontSize?: number;
  width?: number;
  preferredPixelRatio?: number;
  backgroundColor?: string;
  mode?: "single" | "split";
  splitMaxHeight?: number;
}

export interface LongImagePreview {
  dataUrl: string;
  width: number;
  height: number;
  pages: SplitPage[];
  pixelRatio: number;
  /** 预览图的 PNG 字节数，用来估算导出大小 */
  bytes: number;
}

/** 在画布尺寸上限内取尽量高的倍率，超长文章自动降低清晰度而不是导出失败 */
export function computeExportPixelRatio(
  width: number,
  height: number,
  preferred = PREFERRED_PIXEL_RATIO,
): number {
  if (width <= 0 || height <= 0) return preferred;
  const bySide = MAX_CANVAS_SIDE / Math.max(width, height);
  const byArea = Math.sqrt(MAX_CANVAS_AREA / (width * height));
  return Math.floor(Math.min(preferred, bySide, byArea) * 1000) / 1000;
}

const buildBaseName = (markdown: string): string => {
  const heading = markdown.match(/^#{1,2}\s+(.+)$/m)?.[1]?.trim();
  const cleaned = Array.from(
    (heading || "WeMD 长图").replace(/[\\/:*?"<>|]/g, "_"),
  )
    .filter((char) => char.charCodeAt(0) >= 32)
    .join("")
    .trim();
  return Array.from(cleaned).slice(0, 60).join("") || "WeMD 长图";
};

interface PreparedExport {
  container: HTMLDivElement;
  slots: ImageSlot[];
  width: number;
  height: number;
  fontEmbedCss?: string;
}

const prepareExportContainer = async (
  markdown: string,
  css: string,
  options: LongImageExportOptions,
): Promise<PreparedExport> => {
  const width = options.width ?? DEFAULT_WIDTH;
  const { container } = await renderWechatContainer(markdown, css, {
    showMacBar: options.showMacBar,
    width: `${width}px`,
    tableWrap: true,
    fontFamily: options.fontFamily,
    fontFallback: options.fontFallback,
    fontSize: options.fontSize,
    preserveMotionMeta: true,
  });

  try {
    // 代码块在长图里自动换行；滑动图组改为纵向排列
    container.querySelectorAll<HTMLElement>("pre > code").forEach((code) => {
      code.style.whiteSpace = "pre-wrap";
      code.style.overflowWrap = "anywhere";
    });
    container
      .querySelectorAll<HTMLElement>(".imageflow-layer2")
      .forEach((layer) => {
        layer.style.whiteSpace = "normal";
        layer.style.overflowX = "visible";
      });
    container
      .querySelectorAll<HTMLElement>(".imageflow-layer3")
      .forEach((item) => {
        item.style.display = "block";
        item.style.width = "100%";
        item.style.marginRight = "0";
        item.style.marginBottom = "10px";
      });
    container.querySelectorAll<HTMLElement>(".imageflow-img").forEach((img) => {
      img.style.width = "100%";
      img.style.height = "auto";
      img.style.maxWidth = "100%";
      img.style.maxHeight = "none";
      img.style.objectFit = "";
    });
    container.querySelectorAll(".imageflow-caption").forEach((c) => c.remove());
    expandSvgMotionsForLongImage(container);

    await Promise.all(
      Array.from(container.querySelectorAll("img")).map((img) =>
        img.complete ? undefined : img.decode().catch(() => undefined),
      ),
    );
    applyJustifiedImageRows(container);
    const slots = takeOutImages(container);
    container.querySelectorAll<HTMLElement>("*").forEach((el) => {
      const { overflowX, overflowY } = getComputedStyle(el);
      if (/auto|scroll/.test(overflowX + overflowY))
        el.style.scrollbarWidth = "none";
    });

    let fontEmbedCss: string | undefined;
    if (options.fontFamily) {
      const parts: string[] = [];
      // 传入 fontEmbedCSS 时 html-to-image 不再自动收集页面字体，需显式补 KaTeX
      if (container.querySelector(".katex")) {
        try {
          parts.push(await getFontEmbedCSS(container));
        } catch (error) {
          console.warn("[WeMD] KaTeX 字体收集失败", error);
        }
      }
      const hostedCss = getExportFontEmbedCss(options.fontFamily);
      if (hostedCss) parts.push(hostedCss);
      fontEmbedCss = parts.filter(Boolean).join("\n") || undefined;
    }

    return {
      container,
      slots,
      width,
      height: container.scrollHeight,
      fontEmbedCss,
    };
  } catch (error) {
    container.remove();
    throw error;
  }
};

const renderToCanvas = (
  target: HTMLElement,
  width: number,
  height: number,
  ratio: number,
  options: LongImageExportOptions,
  fontEmbedCss?: string,
) =>
  toCanvas(target, {
    width,
    height,
    pixelRatio: ratio,
    backgroundColor: resolveBackgroundColor(options.backgroundColor),
    imagePlaceholder: IMAGE_PLACEHOLDER,
    fontEmbedCSS: fontEmbedCss,
    style: { opacity: "1", position: "static", zIndex: "auto" },
  });

const capturePage = async (
  prepared: PreparedExport,
  page: SplitPage,
  options: LongImageExportOptions,
  images: LoadedImages,
): Promise<Blob> => {
  const root = prepared.container.firstElementChild;
  if (!root) throw new Error("没有可导出的内容");

  const pageHeight = page.bottom - page.top;
  const wrapper = document.createElement("div");
  wrapper.style.cssText = `position:fixed;left:0;top:0;width:${prepared.width}px;height:${pageHeight}px;overflow:hidden;opacity:0;pointer-events:none;z-index:-1;`;
  wrapper.style.colorScheme = "light";
  wrapper.style.color = "#000000";
  applyLightRootVars(wrapper);
  const clone = root.cloneNode(true) as HTMLElement;
  clone.style.transform = `translateY(${-page.top}px)`;
  clone.style.transformOrigin = "top left";
  wrapper.appendChild(clone);
  document.body.appendChild(wrapper);

  try {
    const ratio = computeExportPixelRatio(
      prepared.width,
      pageHeight,
      options.preferredPixelRatio,
    );
    const canvas = await renderToCanvas(
      wrapper,
      prepared.width,
      pageHeight,
      ratio,
      options,
      prepared.fontEmbedCss,
    );
    drawImages(canvas, prepared.slots, images, {
      offsetY: page.top,
      width: prepared.width,
      pageTop: page.top,
      pageBottom: page.bottom,
    });
    return await canvasToPng(canvas);
  } finally {
    wrapper.remove();
  }
};

const captureFullImage = async (
  prepared: PreparedExport,
  options: LongImageExportOptions,
  images: LoadedImages,
): Promise<Blob> => {
  const ratio = computeExportPixelRatio(
    prepared.width,
    prepared.height,
    options.preferredPixelRatio,
  );
  const canvas = await renderToCanvas(
    prepared.container,
    prepared.width,
    prepared.height,
    ratio,
    options,
    prepared.fontEmbedCss,
  );
  drawImages(canvas, prepared.slots, images, {
    width: prepared.width,
    pageTop: 0,
    pageBottom: prepared.height,
  });
  return canvasToPng(canvas);
};

export async function renderLongImagePreview(
  markdown: string,
  css: string,
  options: LongImageExportOptions = {},
): Promise<LongImagePreview> {
  const prepared = await prepareExportContainer(markdown, css, options);
  try {
    if (prepared.height < 2) {
      return {
        dataUrl: "",
        width: prepared.width,
        height: 0,
        pages: [],
        pixelRatio: 0,
        bytes: 0,
      };
    }
    const pages =
      options.mode === "split"
        ? computeSplitPages(
            prepared.container,
            options.splitMaxHeight ?? DEFAULT_SPLIT_MAX_HEIGHT,
          )
        : [{ top: 0, bottom: prepared.height }];
    const ratio = computeExportPixelRatio(prepared.width, prepared.height, 2);
    const canvas = await renderToCanvas(
      prepared.container,
      prepared.width,
      prepared.height,
      ratio,
      options,
      prepared.fontEmbedCss,
    );
    const images = await loadImages(prepared.slots);
    try {
      drawImages(canvas, prepared.slots, images, {
        width: prepared.width,
        pageTop: 0,
        pageBottom: prepared.height,
      });
      const ctx = canvas.getContext("2d");
      if (ctx && pages.length > 1) {
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.fillStyle = "#07c160";
        pages.slice(0, -1).forEach((p) => {
          ctx.fillRect(0, Math.round(p.bottom * ratio), canvas.width, 1);
        });
        ctx.restore();
      }
      const dataUrl = canvas.toDataURL("image/png");
      canvas.width = 0;
      canvas.height = 0;
      const bytes = Math.round(
        (Math.max(0, dataUrl.length - dataUrl.indexOf(",") - 1) * 3) / 4,
      );
      return {
        dataUrl,
        width: prepared.width,
        height: prepared.height,
        pages,
        pixelRatio: ratio,
        bytes,
      };
    } finally {
      releaseImages(images);
    }
  } finally {
    prepared.container.remove();
  }
}

/** 用预览图的字节数按像素面积比例估算导出后的 PNG 大小 */
export const estimateExportBytes = (
  preview: Pick<LongImagePreview, "height" | "pixelRatio" | "pages" | "bytes">,
  clarity: number,
  width = DEFAULT_WIDTH,
): number => {
  if (preview.height < 2 || preview.pixelRatio <= 0 || preview.bytes <= 0)
    return 0;
  const pages =
    preview.pages.length > 0
      ? preview.pages
      : [{ top: 0, bottom: preview.height }];
  const exportArea = pages.reduce((sum, page) => {
    const h = page.bottom - page.top;
    const ratio = computeExportPixelRatio(width, h, clarity);
    return sum + h * ratio * ratio;
  }, 0);
  return Math.round(
    preview.bytes *
      (exportArea / (preview.height * preview.pixelRatio * preview.pixelRatio)),
  );
};

const zipBlobs = (files: Record<string, Uint8Array>): Promise<Uint8Array> =>
  new Promise((resolve, reject) => {
    zip(files, { level: 0 }, (error, data) =>
      error ? reject(error) : resolve(data),
    );
  });

const notifyBlockedImages = (
  toastId: string,
  blockedImages: string[],
  prefix: string,
) => {
  const unique = Array.from(new Set(blockedImages));
  if (unique.length > 0) {
    toast(`${prefix}，${unique.length} 张图片无法读取，已用占位图代替`, {
      id: toastId,
      icon: "⚠️",
      duration: 5000,
    });
  } else {
    toast.success(prefix, { id: toastId });
  }
};

// 导出耗时一两秒，期间重复点击（顶栏、浮动工具栏、移动端入口共用）直接忽略
let exporting = false;

export async function exportLongImage(
  markdown: string,
  css: string,
  options: LongImageExportOptions = {},
): Promise<boolean> {
  if (exporting) return false;
  exporting = true;
  const toastId = toast.loading("正在生成长图...");
  let container: HTMLDivElement | null = null;

  try {
    const prepared = await prepareExportContainer(markdown, css, options);
    container = prepared.container;
    if (prepared.height < 2) throw new Error("文章为空，暂无可导出内容");
    const baseName = buildBaseName(markdown);
    const images = await loadImages(prepared.slots);

    try {
      const pages =
        options.mode === "split"
          ? computeSplitPages(
              container,
              options.splitMaxHeight ?? DEFAULT_SPLIT_MAX_HEIGHT,
            )
          : [];
      if (pages.length <= 1) {
        downloadBlob(
          await captureFullImage(prepared, options, images),
          `${baseName}.png`,
        );
        notifyBlockedImages(toastId, images.blocked, "长图已导出");
        return true;
      }

      const files: Record<string, Uint8Array> = {};
      const pad = String(pages.length).length;
      for (const [index, page] of pages.entries()) {
        toast.loading(`正在导出第 ${index + 1}/${pages.length} 张...`, {
          id: toastId,
        });
        const blob = await capturePage(prepared, page, options, images);
        files[`${baseName}-${String(index + 1).padStart(pad, "0")}.png`] =
          new Uint8Array(await blob.arrayBuffer());
      }

      downloadBlob(
        new Blob([await zipBlobs(files)], { type: "application/zip" }),
        `${baseName}-${pages.length}张.zip`,
      );
      notifyBlockedImages(
        toastId,
        images.blocked,
        `已导出 ${pages.length} 张长图`,
      );
      return true;
    } finally {
      releaseImages(images);
    }
  } catch (error) {
    console.error("导出长图失败:", error);
    const message = error instanceof Error ? error.message : String(error);
    toast.error(`导出长图失败: ${message}`, { id: toastId });
    return false;
  } finally {
    container?.remove();
    exporting = false;
  }
}
