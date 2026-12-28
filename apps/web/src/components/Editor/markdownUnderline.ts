import type { InlineContext, MarkdownExtension } from "@lezer/markdown";
import { Tag, tags } from "@lezer/highlight";

const PLUS = "+".charCodeAt(0);

// C++、g++、i++、Notepad++ 等写法里的 ++ 不是下划线的开始。
// 与 core 的 markdown-it-underline 保持同步
const NAME_BEFORE_PLUS =
  /(?:^|[^a-z0-9_])(?:[cgi]|(?:ms)?vc|devc|clang|libc|libstdc|notepad)$/i;
const NAME_LOOKBEHIND = 8;

const isSpace = (ch: number) =>
  ch === 32 || ch === 9 || ch === 10 || ch === 13 || ch === 12;

export const underlineTag = Tag.define(tags.emphasis);
export const underlineMarkTag = Tag.define(tags.processingInstruction);

const parseUnderline = (cx: InlineContext, next: number, pos: number) => {
  if (next !== PLUS || cx.char(pos + 1) !== PLUS || cx.char(pos + 2) === PLUS) {
    return -1;
  }

  if (pos > 0 && cx.char(pos - 1) === 92) {
    return -1;
  }

  const before = cx.slice(Math.max(cx.offset, pos - NAME_LOOKBEHIND), pos);
  if (NAME_BEFORE_PLUS.test(before)) return -1;

  if (isSpace(cx.char(pos + 2))) return -1;

  const elts = [cx.elt("UnderlineMark", pos, pos + 2)];

  for (let i = pos + 2; i < cx.end - 1; i++) {
    const ch = cx.char(i);
    if (ch === 92) {
      elts.push(cx.elt("Escape", i, i + 2));
      i++;
      continue;
    }

    if (ch === PLUS && cx.char(i + 1) === PLUS) {
      if (isSpace(cx.char(i - 1))) {
        i++;
        continue;
      }
      return cx.addElement(
        cx.elt(
          "Underline",
          pos,
          i + 2,
          elts.concat(cx.elt("UnderlineMark", i, i + 2)),
        ),
      );
    }
  }

  return -1;
};

export const underlineExtension: MarkdownExtension = {
  defineNodes: [
    { name: "Underline", style: { "Underline/...": underlineTag } },
    { name: "UnderlineMark", style: underlineMarkTag },
  ],
  parseInline: [{ name: "Underline", parse: parseUnderline }],
};
