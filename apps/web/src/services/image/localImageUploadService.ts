import { parser as markdownSyntaxParser } from "@lezer/markdown";
import { getDesktop } from "../../lib/platformAdapter";
import {
  isLocalImageSrc,
  resolveLocalImagePath,
} from "../../utils/localImageResolver";
import { ImageHostRequestError } from "./ImageUploader";
import { uploadEditorImage } from "./imageUploadFlow";

// 匹配 markdown 图片语法：![alt](src)、![alt](src "title")、![alt](<src>)
// 分组：1=![alt](  2=尖括号 src  3=普通 src  4=可选 title  5=)
const IMAGE_PATTERN =
  /(!\[[^\]]*\]\()\s*(?:<([^>\n]+)>|([^\s)]+))((?:\s+(?:"[^"\n]*"|'[^'\n]*'|\([^)\n]*\)))?)(\))/g;

export interface LocalImageRef {
  fullMatch: string;
  src: string;
  absPath: string;
  // 同一文件在文中出现过的所有 src 写法
  srcs: string[];
}

export interface LocalImageUploadFailure {
  src: string;
  reason: string;
}

export interface UploadLocalImagesResult {
  markdown: string;
  uploaded: number;
  failed: LocalImageUploadFailure[];
  /** 绝对路径 → 在线地址；调用方可用它在最新正文上重放替换 */
  replacements: Map<string, string>;
  /** 是否因图床限流（HTTP 429）中止了剩余图片 */
  rateLimited: boolean;
  /** 限流中止时未尝试上传的图片数量 */
  skipped: number;
}

export interface UploadLocalImagesDeps {
  readImage?: (absPath: string) => Promise<{
    success: boolean;
    data?: string;
    mime?: string;
    error?: string;
  }>;
  upload?: (file: File) => Promise<string>;
  onProgress?: (done: number, total: number) => void;
  /** 相邻两张图片之间的最小间隔毫秒数；官方图床有单 IP 限流时需要 */
  minIntervalMs?: number;
  /** 判断错误是否为限流，命中后中止剩余请求 */
  isRateLimitError?: (error: unknown) => boolean;
  /** 可注入的等待实现，便于测试 */
  sleep?: (ms: number) => Promise<void>;
}

interface MarkdownImageMatch {
  from: number;
  to: number;
  openEnd: number;
  tailStart: number;
  src: string;
}

// 将围栏代码块、缩进代码块、行内代码与转义符替换成等长空白，保持 UTF-16 下标与原文一致
function maskMarkdownCode(markdown: string): string {
  const ranges: Array<{ from: number; to: number }> = [];
  markdownSyntaxParser.parse(markdown).iterate({
    enter(node) {
      if (
        node.name === "FencedCode" ||
        node.name === "CodeBlock" ||
        node.name === "InlineCode" ||
        node.name === "Escape"
      ) {
        ranges.push({ from: node.from, to: node.to });
        return false;
      }
    },
  });
  if (ranges.length === 0) return markdown;

  const chunks: string[] = [];
  let cursor = 0;
  for (const { from, to } of ranges) {
    if (from < cursor) continue;
    chunks.push(markdown.slice(cursor, from));
    chunks.push(markdown.slice(from, to).replace(/[^\r\n]/g, " "));
    cursor = to;
  }
  chunks.push(markdown.slice(cursor));
  return chunks.join("");
}

function scanLocalImageMatches(markdown: string): MarkdownImageMatch[] {
  const masked = maskMarkdownCode(markdown);
  const pattern = new RegExp(IMAGE_PATTERN.source, "g");
  const matches: MarkdownImageMatch[] = [];

  let match: RegExpExecArray | null;
  while ((match = pattern.exec(masked)) !== null) {
    const src = (match[2] ?? match[3] ?? "").trim();
    if (!src || !isLocalImageSrc(src)) continue;

    const from = match.index;
    const to = from + match[0].length;
    const openEnd = from + match[1].length;
    const tailLength = (match[4]?.length ?? 0) + match[5].length;
    matches.push({
      from,
      to,
      openEnd,
      tailStart: to - tailLength,
      src,
    });
  }

  return matches;
}

// 扫描 markdown 中的本地图片引用（自动跳过代码块与行内代码），按解析后的绝对路径去重
export function collectLocalImageRefs(
  markdown: string,
  baseDir: string,
): LocalImageRef[] {
  const refs: LocalImageRef[] = [];
  const byPath = new Map<string, LocalImageRef>();

  for (const item of scanLocalImageMatches(markdown)) {
    const absPath = resolveLocalImagePath(item.src, baseDir);
    const existing = byPath.get(absPath);
    if (existing) {
      if (!existing.srcs.includes(item.src)) existing.srcs.push(item.src);
      continue;
    }

    const ref: LocalImageRef = {
      fullMatch: markdown.slice(item.from, item.to),
      src: item.src,
      absPath,
      srcs: [item.src],
    };
    byPath.set(absPath, ref);
    refs.push(ref);
  }

  return refs;
}

// base64 → File，逐字节拷贝避免大数组展开导致栈溢出
export function base64ToFile(
  base64: string,
  filename: string,
  mime: string,
): File {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new File([bytes], filename, { type: mime });
}

function basenameOf(filePath: string): string {
  const parts = filePath.split(/[\\/]/);
  return parts[parts.length - 1] || "image.png";
}

const defaultReadImage: NonNullable<UploadLocalImagesDeps["readImage"]> = (
  absPath,
) => {
  const readImage = getDesktop()?.fs.readImage;
  if (!readImage) {
    return Promise.resolve({
      success: false,
      error: "当前环境不支持读取本地图片",
    });
  }
  return readImage(absPath);
};

const defaultUpload: NonNullable<UploadLocalImagesDeps["upload"]> = async (
  file,
) => {
  const result = await uploadEditorImage(file);
  return result.url;
};

const defaultSleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

// 429 限流：优先看 HTTP 状态码，其次兜底匹配错误文案
export function isRateLimitError(error: unknown): boolean {
  if (error instanceof ImageHostRequestError && error.status === 429) {
    return true;
  }
  const message = error instanceof Error ? error.message : String(error);
  return /(^|\D)429(\D|$)|too many requests|请求(过于)?频繁|限流/i.test(
    message,
  );
}

// 把「绝对路径 → 在线地址」映射应用回 markdown，仅替换代码块以外的真实图片。
// 上传结束前正文可能已被继续编辑，用最新正文重放一遍才不会把期间的内容覆盖掉。
export function applyLocalImageReplacements(
  markdown: string,
  baseDir: string,
  replacements: ReadonlyMap<string, string>,
): string {
  if (replacements.size === 0) return markdown;

  const chunks: string[] = [];
  let cursor = 0;
  for (const item of scanLocalImageMatches(markdown)) {
    const url = replacements.get(resolveLocalImagePath(item.src, baseDir));
    if (!url) continue;
    chunks.push(markdown.slice(cursor, item.openEnd));
    chunks.push(url);
    chunks.push(markdown.slice(item.tailStart, item.to));
    cursor = item.to;
  }
  if (cursor === 0) return markdown;
  chunks.push(markdown.slice(cursor));
  return chunks.join("");
}

// 把 markdown 里所有本地图片上传到图床，并把代码块以外的真实图片 src 替换为在线链接
export async function uploadLocalImagesInMarkdown(
  markdown: string,
  baseDir: string,
  deps: UploadLocalImagesDeps = {},
): Promise<UploadLocalImagesResult> {
  const readImage = deps.readImage ?? defaultReadImage;
  const upload = deps.upload ?? defaultUpload;
  const sleep = deps.sleep ?? defaultSleep;
  const isRateLimited = deps.isRateLimitError ?? isRateLimitError;
  const minIntervalMs = deps.minIntervalMs ?? 0;

  const refs = collectLocalImageRefs(markdown, baseDir);
  const urlByPath = new Map<string, string>();
  const failed: LocalImageUploadFailure[] = [];
  let rateLimited = false;
  let skipped = 0;

  deps.onProgress?.(0, refs.length);

  for (const [index, ref] of refs.entries()) {
    // 官方图床按 IP 限流，逐张之间留出间隔，避免连续请求直接 429
    if (index > 0 && minIntervalMs > 0) await sleep(minIntervalMs);

    try {
      const res = await readImage(ref.absPath);
      if (!res.success || !res.data) {
        throw new Error(res.error || "读取图片失败");
      }
      const file = base64ToFile(
        res.data,
        basenameOf(ref.absPath),
        res.mime || "image/png",
      );
      urlByPath.set(ref.absPath, await upload(file));
    } catch (error) {
      failed.push({
        src: ref.src,
        reason: error instanceof Error ? error.message : String(error),
      });
      // 命中限流后剩余的图片只会继续被拒，直接中止并把数量报给调用方
      if (isRateLimited(error)) {
        rateLimited = true;
        skipped = refs.length - index - 1;
        deps.onProgress?.(index + 1, refs.length);
        break;
      }
    }
    deps.onProgress?.(index + 1, refs.length);
  }

  return {
    markdown: applyLocalImageReplacements(markdown, baseDir, urlByPath),
    uploaded: urlByPath.size,
    failed,
    replacements: urlByPath,
    rateLimited,
    skipped,
  };
}
