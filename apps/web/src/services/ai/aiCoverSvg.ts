import {
  USER_IMAGE_PLACEHOLDER,
  USER_LOGO_PLACEHOLDER,
  type CoverLocalImage,
} from "./aiCoverPrompt";
import { canvasToPng } from "../longImageCanvas";

export const COVER_LARGE_SIZE = { width: 1175, height: 500 } as const;
export const COVER_SQUARE_SIZE = { width: 500, height: 500 } as const;
export const COVER_EXPORT_SCALE = 2;

const SVG_NS = "http://www.w3.org/2000/svg";
const XLINK_NS = "http://www.w3.org/1999/xlink";
const XMLNS_NS = "http://www.w3.org/2000/xmlns/";

const BLOCKED_TAGS = new Set([
  "script",
  "foreignobject",
  "iframe",
  "object",
  "embed",
  "audio",
  "video",
  "link",
  "animate",
  "animatemotion",
  "animatetransform",
  "set",
]);

/** 清洗 CSS 中的 @import 与任意非内部锚点（#id）的 url(...) 引用 */
const sanitizeCssUrls = (css: string): string =>
  css
    .replace(/@import\b[^;]*;?/gi, "")
    .replace(/url\(\s*["']?\s*(?!#)[^)]*\)/gi, "none");

export interface HydrateCoverOptions {
  width: number;
  height: number;
  logo?: CoverLocalImage | null;
  image?: CoverLocalImage | null;
  fontEmbedCss?: string | null;
}

const resolveSafeImageHref = (
  rawHref: string,
  logo?: CoverLocalImage | null,
  image?: CoverLocalImage | null,
): string | null => {
  const trimmed = rawHref.trim();
  if (trimmed === USER_LOGO_PLACEHOLDER) return logo?.dataUrl ?? null;
  if (trimmed === USER_IMAGE_PLACEHOLDER) return image?.dataUrl ?? null;
  if (/^data:image\/(?:png|jpe?g|webp|gif);base64,/i.test(trimmed)) {
    return trimmed;
  }
  return null;
};

const HTML_ENTITY_MAP: Record<string, string> = {
  nbsp: "&#160;",
  copy: "©",
  reg: "®",
  trade: "™",
  mdash: "—",
  ndash: "–",
  hellip: "…",
  middot: "·",
  bull: "•",
  times: "×",
  divide: "÷",
  plusmn: "±",
  ldquo: "“",
  rdquo: "”",
  lsquo: "‘",
  rsquo: "’",
};

/** 预修复大模型生成 SVG 时最常见的严格 XML 语法瑕疵（裸 &、HTML 实体、缺 xlink 命名空间） */
const repairCommonSvgXml = (raw: string): string => {
  let svg = raw
    .trim()
    .replace(/^<\?xml[\s\S]*?\?>\s*/i, "")
    .replace(/^<!DOCTYPE[\s\S]*?>\s*/i, "");

  // 替换 XML 不认的常见 HTML 命名实体，并转义裸 &
  svg = svg.replace(/&([a-zA-Z]+);/g, (full, name: string) => {
    const lower = name.toLowerCase();
    if (
      lower === "amp" ||
      lower === "lt" ||
      lower === "gt" ||
      lower === "quot" ||
      lower === "apos"
    ) {
      return full;
    }
    return HTML_ENTITY_MAP[lower] ?? `&amp;${name};`;
  });
  svg = svg.replace(
    /&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/g,
    "&amp;",
  );

  // 若根节点未声明默认 xmlns，预先补上，避免回退 HTML5 解析后再手动 setAttribute 引发重复 xmlns
  if (!/<svg\b[^>]*\bxmlns\s*=/i.test(svg)) {
    svg = svg.replace(/<svg\b/i, `<svg xmlns="${SVG_NS}"`);
  }

  // 若使用了 xlink: 前缀但根节点未声明 xmlns:xlink，补上声明避免严格 XML 解析报 namespace 错误
  if (/\bxlink:/i.test(svg) && !/\bxmlns:xlink\s*=/i.test(svg)) {
    svg = svg.replace(/<svg\b/i, `<svg xmlns:xlink="${XLINK_NS}"`);
  }

  return svg;
};

const parseSvgDocument = (rawSvg: string): { doc: Document; root: Element } => {
  const repaired = repairCommonSvgXml(rawSvg);
  const parser = new DOMParser();

  const xmlDoc = parser.parseFromString(repaired, "image/svg+xml");
  if (
    !xmlDoc.querySelector("parsererror") &&
    xmlDoc.documentElement &&
    xmlDoc.documentElement.tagName.toLowerCase() === "svg"
  ) {
    return { doc: xmlDoc, root: xmlDoc.documentElement };
  }

  // 严格 XML 仍报错（如漏写自闭合斜杠、重复属性）时，退回 HTML5 宽容 SVG 解析器自动修复
  const htmlDoc = parser.parseFromString(repaired, "text/html");
  const htmlSvg = htmlDoc.querySelector("svg");
  if (!htmlSvg) {
    throw new Error("AI 返回的 SVG 语法无效，请重试生成");
  }
  return { doc: htmlDoc, root: htmlSvg };
};

/**
 * 清洗 AI 生成的 SVG：移除脚本、事件属性、foreignObject 与外链资源，
 * 替换本地 Logo/配图占位符并内嵌已加载的 WeMD 字体 @font-face。
 */
export const sanitizeAndHydrateCoverSvg = (
  rawSvg: string,
  options: HydrateCoverOptions,
): string => {
  const { root } = parseSvgDocument(rawSvg);

  // 仅当 XMLSerializer 不会自动输出默认命名空间时才通过 XMLNS 命名空间补齐，防止 HTML5 回退路径出现重复 xmlns
  if (
    root.namespaceURI !== SVG_NS &&
    root.getAttributeNS(XMLNS_NS, "xmlns") !== SVG_NS
  ) {
    root.setAttributeNS(XMLNS_NS, "xmlns", SVG_NS);
  }
  root.setAttribute("width", String(options.width));
  root.setAttribute("height", String(options.height));
  if (!root.getAttribute("viewBox")) {
    root.setAttribute("viewBox", `0 0 ${options.width} ${options.height}`);
  }

  const removeAttr = (el: Element, attr: Attr) => {
    if (attr.namespaceURI) {
      el.removeAttributeNS(attr.namespaceURI, attr.localName);
    } else {
      el.removeAttribute(attr.name);
    }
  };

  const sanitizeAttrs = (el: Element, isImage: boolean): boolean => {
    let resolvedImageHref: string | null = null;
    for (const attr of Array.from(el.attributes)) {
      const local = (attr.localName || attr.name).toLowerCase();
      const name = attr.name.toLowerCase();
      const val = attr.value.trim();

      // 放行安全命名空间声明（SVG / XLink），剔除其他命名空间声明防止外来元素注入
      if (
        attr.namespaceURI === XMLNS_NS ||
        name === "xmlns" ||
        name.startsWith("xmlns:")
      ) {
        if (val !== SVG_NS && val !== XLINK_NS) {
          removeAttr(el, attr);
        }
        continue;
      }

      if (local.startsWith("on") || /^(?:javascript|vbscript):/i.test(val)) {
        removeAttr(el, attr);
        continue;
      }

      if (local === "style") {
        el.setAttribute("style", sanitizeCssUrls(val));
        continue;
      }

      if (local === "href") {
        if (isImage) {
          const safe = resolveSafeImageHref(val, options.logo, options.image);
          if (safe) {
            resolvedImageHref = safe;
            if (name !== "href") removeAttr(el, attr);
          } else {
            el.remove();
            return false;
          }
        } else if (!val.startsWith("#")) {
          // 除 <image> 与内部引用（#id）外禁止任何外部/自定义前缀 href
          removeAttr(el, attr);
        }
      }
    }
    if (isImage) {
      if (!resolvedImageHref) {
        el.remove();
        return false;
      }
      el.setAttribute("href", resolvedImageHref);
    }
    return true;
  };

  sanitizeAttrs(root, false);

  const walk = (el: Element) => {
    for (const child of Array.from(el.children)) {
      const localTag = (child.localName || child.tagName).toLowerCase();
      // 仅允许 SVG 命名空间节点，彻底阻止带前缀的 XHTML/外来命名空间元素绕过清洗
      if (
        (child.namespaceURI && child.namespaceURI !== SVG_NS) ||
        BLOCKED_TAGS.has(localTag)
      ) {
        child.remove();
        continue;
      }
      if (localTag === "style" && child.textContent) {
        child.textContent = sanitizeCssUrls(child.textContent);
      }
      if (!sanitizeAttrs(child, localTag === "image")) {
        continue;
      }
      walk(child);
    }
  };
  walk(root);

  let serialized = new XMLSerializer().serializeToString(root);
  if (!/<svg\b[^>]*\bxmlns\s*=/i.test(serialized)) {
    serialized = serialized.replace(/<svg\b/i, `<svg xmlns="${SVG_NS}"`);
  }
  if (!options.fontEmbedCss) return serialized;

  // 在序列化后再拼接内嵌 @font-face，避免数 MB Base64 字体经过 DOM 与 XMLSerializer 造成主线程卡顿
  const safeCss = options.fontEmbedCss
    .replace(/<\/style/gi, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;");
  const openEnd = serialized.indexOf(">");
  if (openEnd === -1 || serialized[openEnd - 1] === "/") return serialized;
  return `${serialized.slice(0, openEnd + 1)}<defs><style>${safeCss}</style></defs>${serialized.slice(openEnd + 1)}`;
};

const loadSvgToImage = async (svgMarkup: string): Promise<HTMLImageElement> => {
  const blob = new Blob([svgMarkup], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
};

/** 将单张封面 SVG 2 倍高清渲染为本地 PNG Blob */
export const renderCoverSvgToPng = async (
  hydratedSvg: string,
  width: number,
  height: number,
  scale = COVER_EXPORT_SCALE,
): Promise<Blob> => {
  const img = await loadSvgToImage(hydratedSvg);
  const canvas = document.createElement("canvas");
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("浏览器不支持 Canvas 导出");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvasToPng(canvas);
};

/** 将 2.35:1 大图与 1:1 小图拼合为 3.35:1（3350×1000）完整合图 PNG，供公众号后台一次上传裁剪 */
export const renderCombinedCoverPng = async (
  hydratedLargeSvg: string,
  hydratedSquareSvg: string,
  scale = COVER_EXPORT_SCALE,
): Promise<Blob> => {
  const [largeImg, squareImg] = await Promise.all([
    loadSvgToImage(hydratedLargeSvg),
    loadSvgToImage(hydratedSquareSvg),
  ]);
  const largeW = COVER_LARGE_SIZE.width * scale;
  const squareW = COVER_SQUARE_SIZE.width * scale;
  const height = COVER_LARGE_SIZE.height * scale;

  const canvas = document.createElement("canvas");
  canvas.width = largeW + squareW;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("浏览器不支持 Canvas 导出");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(largeImg, 0, 0, largeW, height);
  ctx.drawImage(squareImg, largeW, 0, squareW, height);
  return canvasToPng(canvas);
};
