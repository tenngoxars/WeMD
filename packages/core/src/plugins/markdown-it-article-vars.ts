import type MarkdownIt from "markdown-it";

const LIVE_VAR_RE = /\{\{(wordCount|readTime)\}\}/g;
const INLINE_VAR_RE = /^\{\{(wordCount|readTime)\}\}/;
const WORDS_PER_MINUTE = 400;

export interface ArticleVarsEnv {
  wordCount?: number;
  readTime?: number;
}

interface ResolvedArticleVars {
  wordCount: string;
  readTime: string;
}

type ParserEnv = {
  articleVars?: ArticleVarsEnv;
  __wemdResolvedArticleVars?: ResolvedArticleVars;
};

/**
 * 统计文章纯文本字数（剔除 frontmatter、代码块、Markdown 语法与动态变量标记本身）
 */
export const countArticleWords = (markdown: string): number => {
  if (!markdown || !markdown.trim()) return 0;

  let text = markdown;
  // 跳过开头 YAML frontmatter
  text = text.replace(/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/, "");
  // 剔除动态变量标记本身，避免占位符影响字数
  text = text.replace(LIVE_VAR_RE, "");
  // 剔除围栏代码块与行内代码
  text = text.replace(/```[\s\S]*?```/g, "");
  text = text.replace(/`[^`]+`/g, "");
  // 剔除 ::: 自定义容器指令行
  text = text.replace(/^:::.*$/gm, "");
  // 剔除图片，保留链接文案
  text = text.replace(/!\[.*?\]\(.*?\)/g, "");
  text = text.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1");
  // 剔除标题、格式、引用、列表、分割线与 HTML 标签
  text = text.replace(/^#{1,6}\s+/gm, "");
  text = text.replace(/(\*\*|__)(.*?)\1/g, "$2");
  text = text.replace(/(\*|_)(.*?)\1/g, "$2");
  text = text.replace(/~~(.*?)~~/g, "$1");
  text = text.replace(/==(.*?)==/g, "$1");
  text = text.replace(/\+\+(.*?)\+\+/g, "$1");
  text = text.replace(/^>\s*(?:\[![A-Z]+\])?\s*/gm, "");
  text = text.replace(/^[\s]*[-*+]\s+/gm, "");
  text = text.replace(/^[\s]*\d+\.\s+/gm, "");
  text = text.replace(/^[\s]*[-*_]{3,}[\s]*$/gm, "");
  text = text.replace(/<[^>]+>/g, "");
  text = text.replace(/\s+/g, " ").trim();

  return text.length;
};

export const estimateReadMinutes = (words: number): number =>
  Math.max(1, Math.ceil(Math.max(0, words) / WORDS_PER_MINUTE));

/**
 * 渲染正文中的 {{wordCount}} 与 {{readTime}}：
 * - core 阶段（inline 前）按全文统一计算一次并缓存到 env
 * - inline 阶段挂在 ddmd_ruby 之前，既避免 {..|..} 吞掉含 | 的相邻变量，
 *   又位于 backticks / math_inline / html_inline 之后，天然跳过代码与公式
 */
export default function markdownItArticleVars(md: MarkdownIt): void {
  md.core.ruler.before("inline", "article_vars_init", (state) => {
    const env = (state.env ??= {}) as ParserEnv;
    delete env.__wemdResolvedArticleVars;

    if (!state.src.includes("{{")) return;

    const envVars = env.articleVars;
    const computedWords =
      typeof envVars?.wordCount === "number"
        ? envVars.wordCount
        : countArticleWords(state.src);
    const computedReadTime =
      typeof envVars?.readTime === "number"
        ? envVars.readTime
        : estimateReadMinutes(computedWords);

    env.__wemdResolvedArticleVars = {
      wordCount: String(computedWords),
      readTime: String(computedReadTime),
    };
  });

  const inlineRule = (
    state: Parameters<Parameters<typeof md.inline.ruler.before>[2]>[0],
    silent: boolean,
  ): boolean => {
    if (state.src.charCodeAt(state.pos) !== 0x7b /* { */) return false;
    const match = state.src.slice(state.pos).match(INLINE_VAR_RE);
    if (!match) return false;

    const env = state.env as ParserEnv | undefined;
    const resolved = env?.__wemdResolvedArticleVars;
    if (!resolved) return false;

    if (!silent) {
      const token = state.push("text", "", 0);
      token.content = resolved[match[1] as keyof ResolvedArticleVars] ?? "";
    }

    state.pos += match[0].length;
    return true;
  };

  // 若已注册 markdown-it-ruby 的 ddmd_ruby 规则，则插在其前面；否则插在 text 之前
  try {
    md.inline.ruler.before("ddmd_ruby", "article_vars", inlineRule);
  } catch {
    md.inline.ruler.before("text", "article_vars", inlineRule);
  }
}
