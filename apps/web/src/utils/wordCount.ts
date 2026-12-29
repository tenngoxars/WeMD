import { countArticleWords } from "@wemd/core";

/**
 * 计算 Markdown 文本的纯文本字数（与 @wemd/core 动态变量 {{wordCount}} 口径完全一致）
 */
export function countWords(markdown: string): number {
  return countArticleWords(markdown);
}

/**
 * 计算行数
 */
export function countLines(markdown: string): number {
  if (!markdown || markdown.trim() === "") {
    return 0;
  }
  return markdown.split("\n").length;
}
