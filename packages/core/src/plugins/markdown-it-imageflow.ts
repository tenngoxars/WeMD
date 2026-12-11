import MarkdownIt from "markdown-it";
import StateBlock from "markdown-it/lib/rules_block/state_block";
import Token from "markdown-it/lib/token";

export interface ImageFlowOptions {
  limitless?: boolean;
  limit?: number;
}

type ImageLayoutKind = "slider" | "2col" | "3col" | "hero";

interface ParsedImageItem {
  alt: string;
  src: string;
}

interface ImageLayoutMeta {
  kind: ImageLayoutKind;
  items: ParsedImageItem[];
}

const defaultOption: Required<ImageFlowOptions> = {
  limitless: false,
  limit: 10,
};

// 单张 Markdown 图片：![alt](src)，允许嵌套一级括号避免误截断带括号 URL
const SINGLE_IMAGE_RE = /^!\[([^[\]]*)\]\(([^()\s]+(?:\([^()]*\)[^()\s]*)*)\)$/;
const INLINE_LIST_RE =
  /^<((?:!\[[^[\]]*\]\([^()\s]+(?:\([^()]*\)[^()\s]*)*\)(?:[,，]?\s*(?=>)|[,，]\s*(?!>)))+)>$/;
const CONTAINER_OPEN_RE = /^:::\s*([a-z0-9-]+)(?:\s+(\d+))?\s*$/i;
const CONTAINER_CLOSE_RE = /^:::\s*$/;

function parseContainerKind(line: string): ImageLayoutKind | null {
  const match = CONTAINER_OPEN_RE.exec(line);
  if (!match) return null;
  const name = match[1].toLowerCase();
  const arg = match[2];

  if (name === "image-slider" || name === "imageflow") return "slider";
  if (name === "image-2col") return "2col";
  if (name === "image-3col") return "3col";
  if (name === "image-grid") {
    if (!arg || arg === "2") return "2col";
    if (arg === "3") return "3col";
    return null;
  }
  if (name === "image-hero") return "hero";
  return null;
}

function parseSingleImage(raw: string): ParsedImageItem | null {
  const m = SINGLE_IMAGE_RE.exec(raw.trim());
  if (!m) return null;
  return { alt: m[1], src: m[2] };
}

function parseInlineLine(line: string): ParsedImageItem[] | null {
  const trimmed = line.trim();
  if (!trimmed.startsWith("<") || !trimmed.endsWith(">")) return null;
  const match = INLINE_LIST_RE.exec(trimmed);
  if (!match) return null;

  const rawItems = match[1].match(
    /!\[[^[\]]*\]\([^()\s]+(?:\([^()]*\)[^()\s]*)*\)/g,
  );
  if (!rawItems || rawItems.length === 0) return null;

  const parsed: ParsedImageItem[] = [];
  for (const item of rawItems) {
    const img = parseSingleImage(item);
    if (!img) return null;
    parsed.push(img);
  }
  return parsed;
}

function renderCellHtml(
  md: MarkdownIt,
  item: ParsedImageItem,
  cellClass: string,
): string {
  const alt = md.utils.escapeHtml(item.alt);
  const src = md.utils.escapeHtml(item.src);
  const caption = item.alt.trim()
    ? `<p class="image-layout-caption">${alt}</p>`
    : "";
  return `<section class="image-layout-cell ${cellClass}"><img alt="${alt}" src="${src}" class="image-layout-img" />${caption}</section>`;
}

function renderGridRows(
  md: MarkdownIt,
  items: ParsedImageItem[],
  cols: 2 | 3,
): string {
  const cellClass = cols === 2 ? "image-layout-cell-2" : "image-layout-cell-3";
  let rowsHtml = "";
  for (let i = 0; i < items.length; i += cols) {
    const chunk = items.slice(i, i + cols);
    let cells = chunk
      .map((item) => renderCellHtml(md, item, cellClass))
      .join("");
    // 末行不足列数时补空占位格，确保 justify-content: space-between 保持左对齐
    for (let pad = chunk.length; pad < cols; pad++) {
      cells += `<section class="image-layout-cell ${cellClass} image-layout-cell-empty"></section>`;
    }
    rowsHtml += `<section class="image-layout-row">${cells}</section>`;
  }
  return rowsHtml;
}

const imageFlowPlugin = (md: MarkdownIt, opt?: ImageFlowOptions) => {
  const options: Required<ImageFlowOptions> = {
    ...defaultOption,
    ...opt,
  };

  const tokenize = (
    state: StateBlock,
    startLine: number,
    endLine: number,
    silent: boolean,
  ) => {
    if (state.sCount[startLine] - state.blkIndent >= 4) {
      return false;
    }

    const firstLine = state.src
      .slice(
        state.bMarks[startLine] + state.tShift[startLine],
        state.eMarks[startLine],
      )
      .trim();

    let kind: ImageLayoutKind | null = null;
    let images: ParsedImageItem[] | null = null;
    let nextLine = startLine + 1;

    const containerKind = parseContainerKind(firstLine);
    if (containerKind) {
      const collected: ParsedImageItem[] = [];
      let closed = false;

      for (let line = startLine + 1; line < endLine; line++) {
        const text = state.src
          .slice(state.bMarks[line] + state.tShift[line], state.eMarks[line])
          .trim();

        if (CONTAINER_CLOSE_RE.test(text)) {
          closed = true;
          nextLine = line + 1;
          break;
        }
        if (!text) continue;

        const normalized = text.replace(/[,，]\s*$/, "");
        const img = parseSingleImage(normalized);
        if (!img) {
          return false;
        }
        collected.push(img);
      }

      if (closed && collected.length > 0) {
        kind = containerKind;
        images = collected;
      }
    } else if (firstLine.startsWith("<")) {
      // 兼容历史单行横滑语法：<![图1](url1), ![图2](url2)>
      images = parseInlineLine(firstLine);
      if (images) {
        kind = "slider";
      }
    }

    if (!kind || !images || images.length === 0) {
      return false;
    }

    if (!options.limitless && images.length > options.limit) {
      return false;
    }

    if (silent) {
      return true;
    }

    const tokenType = kind === "slider" ? "imageFlow" : "imageLayout";
    const token = state.push(tokenType, "", 0);
    token.meta =
      kind === "slider"
        ? images
        : ({ kind, items: images } satisfies ImageLayoutMeta);
    token.block = true;
    token.map = [startLine, nextLine];

    state.line = nextLine;
    return true;
  };

  md.renderer.rules.imageFlow = (tokens: Token[], idx: number) => {
    const start = `<section class="imageflow-layer1"><section class="imageflow-layer2">`;
    const end = `</section></section><p class="imageflow-caption"><<< 左右滑动见更多 >>></p>`;
    const items = tokens[idx].meta as ParsedImageItem[];
    let wrappedContent = "";
    for (const item of items) {
      const alt = md.utils.escapeHtml(item.alt);
      const src = md.utils.escapeHtml(item.src);
      wrappedContent += `<section class="imageflow-layer3"><img alt="${alt}" src="${src}" class="imageflow-img" /></section>`;
    }

    return start + wrappedContent + end;
  };

  md.renderer.rules.imageLayout = (tokens: Token[], idx: number) => {
    const { kind, items } = tokens[idx].meta as ImageLayoutMeta;

    if (kind === "2col") {
      return `<section class="image-layout-grid image-layout-2col">${renderGridRows(md, items, 2)}</section>`;
    }

    if (kind === "3col") {
      return `<section class="image-layout-grid image-layout-3col">${renderGridRows(md, items, 3)}</section>`;
    }

    // hero：第 1 张占满全宽主图，其余按两列并排
    const [lead, ...rest] = items;
    const leadAlt = md.utils.escapeHtml(lead.alt);
    const leadSrc = md.utils.escapeHtml(lead.src);
    const leadCaption = lead.alt.trim()
      ? `<p class="image-layout-caption">${leadAlt}</p>`
      : "";
    const leadHtml = `<section class="image-layout-hero-lead"><img alt="${leadAlt}" src="${leadSrc}" class="image-layout-img" />${leadCaption}</section>`;
    const restHtml = rest.length > 0 ? renderGridRows(md, rest, 2) : "";
    return `<section class="image-layout-hero">${leadHtml}${restHtml}</section>`;
  };

  md.block.ruler.before("paragraph", "imageFlow", tokenize, {
    alt: ["paragraph", "reference", "blockquote", "list"],
  });
};

export default imageFlowPlugin;
