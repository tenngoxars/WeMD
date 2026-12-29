/**
 * 长图导出画布与图片层：把图片替换为占位后截图，再直接绘制到 Canvas，
 * 绕开 WebKit 对 SVG foreignObject 内大图 data URI 的绘制限制。
 */

export const IMAGE_PLACEHOLDER =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mN4+PDhfwAJLAPuzvzE0gAAAABJRU5ErkJggg==";
const TRANSPARENT_PIXEL =
  "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";

export const resolveBackgroundColor = (value?: string): string | undefined =>
  value === "transparent" ? undefined : (value ?? "#ffffff");

export interface ImageSlot {
  src: string;
  x: number;
  y: number;
  width: number;
  height: number;
  radius: number;
  contain: boolean;
}

export interface LoadedImages {
  placeholder: { image: HTMLImageElement; release: () => void } | null;
  loaded: Array<{ image: HTMLImageElement; release: () => void } | null>;
  blocked: string[];
}

interface DrawImagesOptions {
  offsetY?: number;
  width?: number;
  pageTop?: number;
  pageBottom?: number;
}

export const takeOutImages = (container: HTMLElement): ImageSlot[] => {
  const origin = container.getBoundingClientRect();
  const px = (value: string) => parseFloat(value) || 0;
  return Array.from(container.querySelectorAll("img")).flatMap((img) => {
    const rect = img.getBoundingClientRect();
    if (!img.src || rect.width === 0 || rect.height === 0) return [];
    const style = getComputedStyle(img);
    const left = px(style.borderLeftWidth) + px(style.paddingLeft);
    const top = px(style.borderTopWidth) + px(style.paddingTop);
    const width =
      rect.width - left - px(style.borderRightWidth) - px(style.paddingRight);
    const height =
      rect.height - top - px(style.borderBottomWidth) - px(style.paddingBottom);
    const corner = style.borderTopLeftRadius;
    const slot: ImageSlot = {
      src: img.currentSrc || img.src,
      x: rect.left - origin.left + left,
      y: rect.top - origin.top + top,
      width,
      height,
      radius: corner.endsWith("%")
        ? (Math.min(width, height) * px(corner)) / 100
        : px(corner),
      contain: style.objectFit === "contain",
    };
    // 锁定尺寸后再换占位，版式不变
    img.style.setProperty("width", `${rect.width}px`, "important");
    img.style.setProperty("height", `${rect.height}px`, "important");
    img.removeAttribute("srcset");
    img.src = TRANSPARENT_PIXEL;
    return [slot];
  });
};

/** 远程图片绕过缓存重请求，避免 WebKit 复用无 CORS 头的缓存响应 */
const loadImage = async (
  src: string,
): Promise<{ image: HTMLImageElement; release: () => void } | null> => {
  let url = src;
  try {
    if (/^https?:/i.test(src)) {
      const response = await fetch(src, { mode: "cors", cache: "no-store" });
      if (!response.ok) return null;
      url = URL.createObjectURL(await response.blob());
    }
    const image = new Image();
    image.src = url;
    await image.decode();
    return { image, release: () => url !== src && URL.revokeObjectURL(url) };
  } catch {
    if (url !== src) URL.revokeObjectURL(url);
    return null;
  }
};

/** 兼容 Safari 15 / 旧内核无 roundRect 的情况 */
const roundedRect = (
  ctx: CanvasRenderingContext2D,
  { x, y, width, height, radius }: ImageSlot,
) => {
  if (typeof ctx.roundRect === "function") {
    ctx.roundRect(x, y, width, height, radius);
    return;
  }
  const r = Math.max(0, Math.min(radius, width / 2, height / 2));
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
};

export const loadImages = async (slots: ImageSlot[]): Promise<LoadedImages> => {
  const [placeholder, ...loaded] = await Promise.all([
    loadImage(IMAGE_PLACEHOLDER),
    ...slots.map((slot) => loadImage(slot.src)),
  ]);
  const blocked = Array.from(
    new Set(
      slots
        .filter((slot, i) => !loaded[i] && /^https?:/i.test(slot.src))
        .map((slot) => slot.src),
    ),
  );
  return { placeholder, loaded, blocked };
};

export const releaseImages = (images: LoadedImages): void => {
  images.placeholder?.release();
  images.loaded.forEach((item) => item?.release());
};

export const drawImages = (
  canvas: HTMLCanvasElement,
  slots: ImageSlot[],
  images: LoadedImages,
  options: DrawImagesOptions = {},
): void => {
  if (slots.length === 0) return;
  const {
    offsetY = 0,
    width = 375,
    pageTop = 0,
    pageBottom = Number.POSITIVE_INFINITY,
  } = options;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("浏览器不支持画布");
  const scale = canvas.width / width;
  ctx.save();
  ctx.scale(scale, scale);

  slots.forEach((slot, index) => {
    if (slot.y + slot.height <= pageTop || slot.y >= pageBottom) return;
    const loadedImage = images.loaded[index]?.image;
    const image = loadedImage ?? images.placeholder?.image;
    if (!image) return;
    let { x, y, width: w, height: h } = slot;
    y -= offsetY;
    if (
      slot.contain &&
      loadedImage &&
      loadedImage.naturalWidth > 0 &&
      loadedImage.naturalHeight > 0
    ) {
      const fit = Math.min(
        w / loadedImage.naturalWidth,
        h / loadedImage.naturalHeight,
      );
      x += (w - loadedImage.naturalWidth * fit) / 2;
      y += (h - loadedImage.naturalHeight * fit) / 2;
      w = loadedImage.naturalWidth * fit;
      h = loadedImage.naturalHeight * fit;
    }
    ctx.save();
    ctx.beginPath();
    roundedRect(ctx, { ...slot, x, y, width: w, height: h });
    ctx.clip();
    ctx.drawImage(image, x, y, w, h);
    ctx.restore();
  });
  ctx.restore();
};

export const canvasToPng = async (canvas: HTMLCanvasElement): Promise<Blob> => {
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/png"),
  );
  canvas.width = 0;
  canvas.height = 0;
  if (!blob) throw new Error("浏览器未生成图片");
  return blob;
};

export const downloadBlob = (blob: Blob, fileName: string) => {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.click();
  // WebKit 可能还没接管下载就销毁 URL，延迟释放
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
};
