import { parser as markdownSyntaxParser } from "@lezer/markdown";
import { getDesktop } from "../../lib/platformAdapter";
import {
  isLocalImageSrc,
  resolveLocalImagePath,
} from "../../utils/localImageResolver";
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

// 把 markdown 里所有本地图片上传到图床，并把代码块以外的真实图片 src 替换为在线链接
export async function uploadLocalImagesInMarkdown(
  markdown: string,
  baseDir: string,
  deps: UploadLocalImagesDeps = {},
): Promise<UploadLocalImagesResult> {
  const readImage = deps.readImage ?? defaultReadImage;
  const upload = deps.upload ?? defaultUpload;

  const matches = scanLocalImageMatches(markdown);
  if (matches.length === 0) {
    return { markdown, uploaded: 0, failed: [] };
  }

  const refs = collectLocalImageRefs(markdown, baseDir);
  const urlByPath = new Map<string, string>();
  const failed: LocalImageUploadFailure[] = [];
  let done = 0;

  for (const ref of refs) {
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
      const url = await upload(file);
      urlByPath.set(ref.absPath, url);
    } catch (error) {
      failed.push({
        src: ref.src,
        reason: error instanceof Error ? error.message : String(error),
      });
    }
    done += 1;
    deps.onProgress?.(done, refs.length);
  }

  if (urlByPath.size === 0) {
    return { markdown, uploaded: 0, failed };
  }

  // 按 collect 时记录的 src 原文替换，仅作用于非代码区匹配到的真实图片范围
  const urlBySrc = new Map<string, string>();
  for (const ref of refs) {
    const url = urlByPath.get(ref.absPath);
    if (!url) continue;
    for (const src of ref.srcs) {
      urlBySrc.set(src, url);
    }
  }

  const chunks: string[] = [];
  let cursor = 0;
  for (const item of matches) {
    const url = urlBySrc.get(item.src);
    if (!url) continue;
    chunks.push(markdown.slice(cursor, item.openEnd));
    chunks.push(url);
    chunks.push(markdown.slice(item.tailStart, item.to));
    cursor = item.to;
  }
  chunks.push(markdown.slice(cursor));

  return {
    markdown: chunks.join(""),
    uploaded: urlByPath.size,
    failed,
  };
}
