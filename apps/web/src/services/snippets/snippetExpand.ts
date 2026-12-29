import { countArticleWords, estimateReadMinutes } from "@wemd/core";
import type { Snippet } from "./snippetTypes";

export interface ExpandSnippetOptions {
  title?: string;
  wordCount?: number;
  readTime?: number;
  now?: Date;
}

export interface ExpandedSnippet {
  text: string;
  cursorOffset: number;
}

export interface EditorSnippetInsertion {
  from: number;
  to: number;
  insert: string;
  cursorPos: number;
}

export { estimateReadMinutes };

/**
 * 逐行扫描 frontmatter、围栏代码块与块级公式状态；
 * onPlainLine 返回 true 时提前中止，最终返回末尾是否仍处于受保护块内。
 */
export const scanProtectedLines = (
  text: string,
  onPlainLine?: (trimmed: string) => boolean,
): boolean => {
  if (!text) return false;
  const lines = text.split("\n");
  let inFrontmatter = false;
  let fenceChar: "`" | "~" | null = null;
  let fenceLen = 0;
  let inMath = false;

  for (let i = 0; i < lines.length; i += 1) {
    const trimmed = lines[i].trim();
    if (i === 0 && trimmed === "---") {
      inFrontmatter = true;
      continue;
    }
    if (inFrontmatter) {
      if (trimmed === "---" || trimmed === "...") inFrontmatter = false;
      continue;
    }
    if (fenceChar) {
      if (new RegExp(`^${fenceChar}{${fenceLen},}\\s*$`).test(trimmed)) {
        fenceChar = null;
        fenceLen = 0;
      }
      continue;
    }
    if (inMath) {
      if (trimmed === "$$") inMath = false;
      continue;
    }
    const fence = trimmed.match(/^(`{3,}|~{3,})/);
    if (fence) {
      fenceChar = fence[1][0] as "`" | "~";
      fenceLen = fence[1].length;
      continue;
    }
    if (trimmed === "$$") {
      inMath = true;
      continue;
    }
    if (onPlainLine?.(trimmed)) return false;
  }

  return inFrontmatter || fenceChar !== null || inMath;
};

/** 提取文章标题：优先正文首个一级标题（跳过 frontmatter/代码块/公式），再回落文件名 */
export const extractArticleTitle = (
  doc: string,
  fallbackTitle?: string,
): string => {
  let heading = "";
  scanProtectedLines(doc, (trimmed) => {
    const match = trimmed.match(/^#\s+(.+?)\s*#*$/);
    if (match?.[1].trim()) {
      heading = match[1].trim();
      return true;
    }
    return false;
  });
  return heading || fallbackTitle?.replace(/\.md$/i, "").trim() || "未命名文章";
};

export const resolveArticleSnippetContext = (
  doc: string,
  fallbackTitle?: string,
): Pick<ExpandSnippetOptions, "title" | "wordCount" | "readTime"> => {
  const wordCount = countArticleWords(doc);
  return {
    title: extractArticleTitle(doc, fallbackTitle),
    wordCount,
    readTime: estimateReadMinutes(wordCount),
  };
};

const PLACEHOLDER_RE = /\{\{(date|title|cursor)\}\}/g;
const formatLocalDate = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/**
 * 展开插入时变量（date / title / cursor）；
 * {{wordCount}} 与 {{readTime}} 保留在源文，由渲染链路随字数实时计算。
 */
export const expandSnippet = (
  content: string,
  options: ExpandSnippetOptions = {},
): ExpandedSnippet => {
  const dateStr = formatLocalDate(options.now ?? new Date());
  const titleStr = options.title ?? "";
  let output = "";
  let lastIndex = 0;
  let explicitCursor: number | null = null;

  PLACEHOLDER_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = PLACEHOLDER_RE.exec(content)) !== null) {
    output += content.slice(lastIndex, match.index);
    if (match[1] === "date") output += dateStr;
    else if (match[1] === "title") output += titleStr;
    else if (explicitCursor === null) explicitCursor = output.length;
    lastIndex = match.index + match[0].length;
  }
  output += content.slice(lastIndex);
  return { text: output, cursorOffset: explicitCursor ?? output.length };
};

const BLOCK_START_RE =
  /^(?::::|>|#{1,6}\s|(?:-|\*|\+)\s|\d+\.\s|```|~~~|\$\$|---|___|\*\*\*|!\[)/;

export const isBlockSnippet = (expandedText: string): boolean => {
  const trimmed = expandedText.trim();
  return (
    Boolean(trimmed) && (trimmed.includes("\n") || BLOCK_START_RE.test(trimmed))
  );
};

/** 构建编辑器插入变更：块级片段自动补足前后空行，防 Markdown 语法黏连 */
export const buildEditorSnippetInsertion = (
  doc: string,
  from: number,
  to: number,
  rawContent: string,
  options: ExpandSnippetOptions & { forceInline?: boolean } = {},
): EditorSnippetInsertion => {
  const expanded = expandSnippet(rawContent, options);
  let prefix = "";
  let suffix = "";

  if (!options.forceInline && isBlockSnippet(expanded.text)) {
    const before = doc.slice(0, from);
    const after = doc.slice(to);
    if (before.trim() && !expanded.text.startsWith("\n")) {
      prefix = before.endsWith("\n\n")
        ? ""
        : before.endsWith("\n")
          ? "\n"
          : "\n\n";
    }
    if (after.trim() && !expanded.text.endsWith("\n")) {
      suffix = after.startsWith("\n\n")
        ? ""
        : after.startsWith("\n")
          ? "\n"
          : "\n\n";
    }
  }

  return {
    from,
    to,
    insert: `${prefix}${expanded.text}${suffix}`,
    cursorPos: from + prefix.length + expanded.cursorOffset,
  };
};

/** 保持列表顺序；有查询词时按短码与名称匹配度优先，同分保序 */
export const filterSnippets = (
  snippets: readonly Snippet[],
  rawQuery: string,
): Snippet[] => {
  const query = rawQuery.trim().replace(/^\/+/, "").toLowerCase();
  if (!query) return [...snippets];

  return snippets
    .map((snippet, index) => {
      const name = snippet.name.toLowerCase();
      const trigger = (snippet.trigger || "").toLowerCase();
      const score =
        trigger === query
          ? 100
          : trigger.startsWith(query)
            ? 85
            : name.startsWith(query)
              ? 75
              : trigger.includes(query)
                ? 60
                : name.includes(query)
                  ? 50
                  : snippet.content.toLowerCase().includes(query)
                    ? 20
                    : 0;
      return { snippet, score, index };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map((entry) => entry.snippet);
};
