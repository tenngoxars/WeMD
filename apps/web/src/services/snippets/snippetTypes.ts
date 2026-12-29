export interface Snippet {
  id: string;
  name: string;
  trigger?: string;
  content: string;
  updatedAt: number;
}

export type SnippetVisualKind = "image" | "motion" | "gallery" | "text";

export interface SnippetVisualMeta {
  kind: SnippetVisualKind;
  thumbnailUrl?: string;
  badge?: string;
  summary: string;
}

export const STARTER_SNIPPETS: readonly Snippet[] = [
  {
    id: "starter-read",
    name: "阅读时长提示",
    trigger: "read",
    content: "> 全文约 {{wordCount}} 字，预计阅读 {{readTime}} 分钟。",
    updatedAt: 1,
  },
  {
    id: "starter-copyright",
    name: "原创版权声明",
    trigger: "copy",
    content: "> 本文《{{title}}》首发于 {{date}}，原创内容未经授权禁止转载。",
    updatedAt: 2,
  },
  {
    id: "starter-card",
    name: "作者名片",
    trigger: "about",
    content: "> **关于作者**\n>\n> 专注效率工具与写作工作流，欢迎关注交流。",
    updatedAt: 3,
  },
  {
    id: "starter-footer",
    name: "文末互动引导",
    trigger: "footer",
    content:
      "---\n\n如果这篇文章对你有帮助，欢迎**点赞、在看、转发**，你的每一次互动都是持续更新的动力。",
    updatedAt: 4,
  },
];

export const createStarterSnippets = (now = Date.now()): Snippet[] =>
  STARTER_SNIPPETS.map((item, i) => ({
    ...item,
    updatedAt: now - (STARTER_SNIPPETS.length - i) * 1000,
  }));

export const createSnippetId = (): string =>
  typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? `snip-${crypto.randomUUID()}`
    : `snip-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

/** 规范化短码：去掉前导斜杠与空白，统一小写 */
export const normalizeTrigger = (raw?: string): string | undefined => {
  const cleaned = raw
    ?.trim()
    .replace(/^\/+/, "")
    .replace(/\s+/g, "-")
    .toLowerCase();
  return cleaned || undefined;
};

const SINGLE_IMAGE_RE =
  /^!\[([^\]]*)\]\(\s*(?:<([^>\s]+)>|([^\s)]+))(?:\s+(?:"[^"]*"|'[^']*'))?\s*\)$/;
const SAFE_THUMBNAIL_RE = /^(?:https?:\/\/|data:image\/|blob:)/i;
const PLACEHOLDER_RE =
  /\{\{(cursor|date|title|wordCount|readTime|selection)\}\}/g;
const SUMMARY_LABELS: Record<string, string> = {
  wordCount: "N",
  readTime: "N",
  title: "文章标题",
  date: "日期",
  cursor: "",
  selection: "",
};

const buildSummary = (content: string): string => {
  const plain = content
    .replace(PLACEHOLDER_RE, (_, key: string) => SUMMARY_LABELS[key] ?? "")
    .replace(/^:::.*$/gm, "")
    .replace(/^\s*(?:---+|\*\*\*+|___+)\s*$/gm, "")
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, (_, alt: string) =>
      alt ? `[图片:${alt}]` : "[图片]",
    )
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^>+\s*(?:\[![A-Z]+\])?\s*/gm, "")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/[*_~`+]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!plain) return "空白片段";
  return plain.length > 56 ? `${plain.slice(0, 56)}…` : plain;
};

/** 从 Markdown 内容自动推断缩略图、类型微标和单行摘要 */
export const inspectSnippetVisual = (content: string): SnippetVisualMeta => {
  const trimmed = content.trim();
  const imgMatch = trimmed
    .replace(PLACEHOLDER_RE, "")
    .trim()
    .match(SINGLE_IMAGE_RE);
  if (imgMatch) {
    const alt = imgMatch[1]?.trim() || "";
    const url = (imgMatch[2] || imgMatch[3] || "").trim();
    return {
      kind: "image",
      thumbnailUrl: SAFE_THUMBNAIL_RE.test(url) ? url : undefined,
      badge: "图片",
      summary: alt ? `图片：${alt}` : "图片片段",
    };
  }
  if (/^:::\s*click-(?:expand|switch|flip|quiz)\b/m.test(trimmed)) {
    return { kind: "motion", badge: "动效", summary: buildSummary(trimmed) };
  }
  if (/^:::\s*image-(?:slider|2col|3col|hero)\b/m.test(trimmed)) {
    return { kind: "gallery", badge: "多图", summary: buildSummary(trimmed) };
  }
  return { kind: "text", summary: buildSummary(trimmed) };
};
