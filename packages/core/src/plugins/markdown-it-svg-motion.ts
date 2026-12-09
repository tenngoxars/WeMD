import MarkdownIt from "markdown-it";
import StateBlock from "markdown-it/lib/rules_block/state_block";
import Token from "markdown-it/lib/token";
import {
  renderSvgMotionHtml,
  type ClickExpandMotion,
  type ClickFlipMotion,
  type ClickQuizMotion,
  type ClickSwitchMotion,
  type SvgMotionPayload,
} from "./svgMotionRenderers";

export interface SvgMotionPluginOptions {
  accentColor?: string;
}

const CONTAINER_OPEN_RE = /^:::\s*([a-z0-9-]+)(?:\s+(.*))?$/i;
const CONTAINER_CLOSE_RE = /^:::\s*$/;
const SINGLE_IMAGE_RE = /^!\[([^[\]]*)\]\(([^()\s]+(?:\([^()]*\)[^()\s]*)*)\)$/;
const QUIZ_OPTION_RE = /^[-*]\s+\[([ xX])\]\s+(.+)$/;
const CARD_ITEM_RE = /^[-*]\s+(.+)$/;

type MotionKind = "expand" | "switch" | "flip" | "quiz";

function parseMotionKind(name: string): MotionKind | null {
  const normalized = name.toLowerCase();
  if (normalized === "click-expand" || normalized === "expand") return "expand";
  if (normalized === "click-switch" || normalized === "switch") return "switch";
  if (normalized === "click-flip" || normalized === "flip") return "flip";
  if (normalized === "click-quiz" || normalized === "quiz") return "quiz";
  return null;
}

function parseImageLine(raw: string): { alt: string; src: string } | null {
  const normalized = raw.trim().replace(/[,，]\s*$/, "");
  const m = SINGLE_IMAGE_RE.exec(normalized);
  if (!m) return null;
  return { alt: m[1], src: m[2] };
}

function parseExpandContainer(
  headerArgs: string,
  bodyLines: string[],
): ClickExpandMotion | null {
  const nonEmpty = bodyLines.filter((l) => l.trim().length > 0);
  if (nonEmpty.length === 0) return null;

  const tokens = headerArgs.trim() ? headerArgs.trim().split(/\s+/) : [];
  let duration = "0.55s";
  let showHint = true;
  let borderless = false;
  let revealRatio = 0.45;
  const titleTokens: string[] = [];

  for (const token of tokens) {
    const low = token.toLowerCase();
    if (low === "快" || low === "fast") {
      duration = "0.35s";
    } else if (low === "适中" || low === "normal") {
      duration = "0.55s";
    } else if (low === "慢" || low === "slow") {
      duration = "0.8s";
    } else if (low === "无提示" || low === "no-hint") {
      showHint = false;
    } else if (low === "无圆角" || low === "borderless") {
      borderless = true;
    } else if (/^0?\.\d+$/.test(low) || /^\d{2}%$/.test(low)) {
      const val = low.endsWith("%") ? parseInt(low, 10) / 100 : parseFloat(low);
      if (Number.isFinite(val) && val >= 0.2 && val <= 0.8) {
        revealRatio = val;
      }
    } else {
      titleTokens.push(token);
    }
  }

  // 所有非空行都是图片（1~2 张）时，走纯图片下拉展开模式
  const parsedImages = nonEmpty.map(parseImageLine);
  if (
    parsedImages.every((img) => img !== null) &&
    parsedImages.length >= 1 &&
    parsedImages.length <= 2
  ) {
    const images = parsedImages as Array<{ alt: string; src: string }>;
    const hintText = titleTokens.join(" ") || "点击展开 ↓";
    return {
      kind: "expand",
      mode: "image",
      images,
      revealRatio,
      duration,
      showHint,
      hintText,
      borderless,
    };
  }

  // 否则走文字卡片展开模式（未写小标签时留空不显示，不强加固定文案）
  const headerTitle = titleTokens.join(" ");
  let title = headerTitle;
  let tag = "";
  let contentStart = 0;

  if (!title) {
    const firstNonEmptyIdx = bodyLines.findIndex((l) => l.trim().length > 0);
    const firstLine = bodyLines[firstNonEmptyIdx]?.trim() || "";
    const parts = firstLine.split("|").map((s) => s.trim());
    title = parts[0];
    if (parts[1]) tag = parts[1];
    contentStart = firstNonEmptyIdx + 1;
  } else if (title.includes("|")) {
    const parts = title.split("|").map((s) => s.trim());
    title = parts[0];
    if (parts[1]) tag = parts[1];
  }

  const body = bodyLines.slice(contentStart).join("\n").trim();
  if (!title || !body) return null;

  return {
    kind: "expand",
    mode: "text",
    tag,
    title,
    body,
    duration,
    showHint,
  };
}

function parseSwitchContainer(
  headerArgs: string,
  bodyLines: string[],
): ClickSwitchMotion | null {
  const nonEmpty = bodyLines.filter((l) => l.trim().length > 0);
  if (nonEmpty.length < 2 || nonEmpty.length > 6) return null;

  const frames: Array<{ alt: string; src: string }> = [];
  for (const line of nonEmpty) {
    const img = parseImageLine(line);
    if (!img) return null;
    frames.push(img);
  }

  const tokens = headerArgs.trim() ? headerArgs.trim().split(/\s+/) : [];
  let transition: "slide" | "fade" = "slide";
  let cycles: 1 | 2 = 2;
  let indicator: "none" | "dots" | "counter" = "dots";
  let duration = "0.45s";
  let borderless = false;

  for (const token of tokens) {
    const low = token.toLowerCase();
    if (low === "左滑" || low === "slide") transition = "slide";
    else if (low === "淡入" || low === "淡出" || low === "fade")
      transition = "fade";
    else if (low === "单次" || low === "once" || low === "1") cycles = 1;
    else if (low === "循环" || low === "loop" || low === "2") cycles = 2;
    else if (low === "无提示" || low === "none") indicator = "none";
    else if (low === "圆点" || low === "小圆点" || low === "dots")
      indicator = "dots";
    else if (low === "页码" || low === "counter") indicator = "counter";
    else if (low === "无圆角" || low === "borderless") borderless = true;
    else if (low === "快" || low === "fast") duration = "0.32s";
    else if (low === "慢" || low === "slow") duration = "0.65s";
  }

  return {
    kind: "switch",
    frames,
    transition,
    cycles,
    indicator,
    duration,
    borderless,
  };
}

function parseQuizContainer(
  headerArgs: string,
  bodyLines: string[],
): ClickQuizMotion | null {
  const nonEmpty = bodyLines.map((l) => l.trim()).filter((l) => l.length > 0);
  if (nonEmpty.length === 0) return null;

  const tokens = headerArgs.trim() ? headerArgs.trim().split(/\s+/) : [];
  let speed: "smooth" | "snappy" = "smooth";
  const restTokens: string[] = [];

  let parsingOptions = true;
  for (const token of tokens) {
    const low = token.toLowerCase();
    if (
      parsingOptions &&
      (low === "干脆" || low === "快" || low === "snappy" || low === "fast")
    ) {
      speed = "snappy";
    } else if (
      parsingOptions &&
      (low === "柔和" || low === "淡出" || low === "smooth")
    ) {
      speed = "smooth";
    } else {
      parsingOptions = false;
      restTokens.push(token);
    }
  }

  const quizOptionLines = nonEmpty.filter((l) => QUIZ_OPTION_RE.test(l));
  if (quizOptionLines.length < 2) return null;

  const nonOptionLine = nonEmpty.find((l) => !QUIZ_OPTION_RE.test(l));
  const question = restTokens.join(" ") || nonOptionLine || "选出你的选项";
  const options = quizOptionLines.slice(0, 6).map((line) => {
    const m = QUIZ_OPTION_RE.exec(line)!;
    const correct = m[1].toLowerCase() === "x";
    const parts = m[2].split("|").map((s) => s.trim());
    return {
      label: parts[0],
      correct,
      feedback: parts[1] || "",
    };
  });

  // 只要有任一选项标了 [x]，就视为判断对错模式；全为 [ ] 则是中性观点/投票模式
  const graded = options.some((o) => o.correct);

  return {
    kind: "quiz",
    speed,
    graded,
    question,
    options,
  };
}

function parseFlipContainer(
  headerArgs: string,
  bodyLines: string[],
): ClickFlipMotion | ClickQuizMotion | null {
  const nonEmpty = bodyLines.map((l) => l.trim()).filter((l) => l.length > 0);
  if (nonEmpty.length === 0) return null;

  // 兼容历史在 click-flip 里写任务列表问答
  const quizOptionLines = nonEmpty.filter((l) => QUIZ_OPTION_RE.test(l));
  if (quizOptionLines.length >= 2) {
    return parseQuizContainer(headerArgs, bodyLines);
  }

  const tokens = headerArgs.trim() ? headerArgs.trim().split(/\s+/) : [];
  let motion: "lift" | "slide" | "fade" = "lift";

  for (const token of tokens) {
    const low = token.toLowerCase();
    if (low === "上浮" || low === "轻抬" || low === "lift") motion = "lift";
    else if (low === "左滑" || low === "滑开" || low === "slide")
      motion = "slide";
    else if (low === "淡出" || low === "原地淡出" || low === "fade")
      motion = "fade";
  }

  // 解析双列翻卡：
  // `- 封面 | 背面内容`
  // `- 封面 | 背面标题 | 背面内容`
  // `- 封面 | 背面标题 | 背面内容 | 自定义角标`
  const cards: Array<{
    badge: string;
    front: string;
    backTitle: string;
    backBody: string;
  }> = [];

  for (const line of nonEmpty) {
    const m = CARD_ITEM_RE.exec(line);
    if (!m) return null;
    const parts = m[1].split("|").map((s) => s.trim());
    const hasValidBody =
      parts.length === 2 ? Boolean(parts[1]) : Boolean(parts[2]);
    if (parts.length < 2 || !parts[0] || !hasValidBody) return null;
    const idx = cards.length + 1;
    const defaultBadge = String(idx).padStart(2, "0");
    if (parts.length === 2) {
      cards.push({
        badge: defaultBadge,
        front: parts[0],
        backTitle: "",
        backBody: parts[1],
      });
    } else if (parts.length === 3) {
      cards.push({
        badge: defaultBadge,
        front: parts[0],
        backTitle: parts[1],
        backBody: parts[2],
      });
    } else {
      cards.push({
        badge: parts[3] || defaultBadge,
        front: parts[0],
        backTitle: parts[1],
        backBody: parts[2],
      });
    }
  }

  if (cards.length === 0 || cards.length > 6) return null;

  return {
    kind: "flip",
    motion,
    cards,
  };
}

const markdownItSvgMotion = (
  md: MarkdownIt,
  options?: SvgMotionPluginOptions,
) => {
  const accentColor = options?.accentColor;

  const tokenize = (
    state: StateBlock,
    startLine: number,
    endLine: number,
    silent: boolean,
  ): boolean => {
    if (state.sCount[startLine] - state.blkIndent >= 4) {
      return false;
    }

    const firstLine = state.src
      .slice(
        state.bMarks[startLine] + state.tShift[startLine],
        state.eMarks[startLine],
      )
      .trim();

    const openMatch = CONTAINER_OPEN_RE.exec(firstLine);
    if (!openMatch) return false;

    const kind = parseMotionKind(openMatch[1]);
    if (!kind) return false;

    const headerArgs = openMatch[2] || "";
    const bodyLines: string[] = [];
    let closed = false;
    let nextLine = startLine + 1;

    for (let line = startLine + 1; line < endLine; line++) {
      const text = state.src
        .slice(state.bMarks[line] + state.tShift[line], state.eMarks[line])
        .trimEnd();
      if (CONTAINER_CLOSE_RE.test(text.trim())) {
        closed = true;
        nextLine = line + 1;
        break;
      }
      bodyLines.push(text.trimStart());
    }

    if (!closed) return false;

    let payload: SvgMotionPayload | null = null;
    if (kind === "expand") {
      payload = parseExpandContainer(headerArgs, bodyLines);
    } else if (kind === "switch") {
      payload = parseSwitchContainer(headerArgs, bodyLines);
    } else if (kind === "quiz") {
      payload = parseQuizContainer(headerArgs, bodyLines);
    } else {
      payload = parseFlipContainer(headerArgs, bodyLines);
    }

    if (!payload) return false;
    if (silent) return true;

    const token = state.push("svgMotion", "", 0);
    token.meta = payload;
    token.block = true;
    token.map = [startLine, nextLine];

    state.line = nextLine;
    return true;
  };

  md.renderer.rules.svgMotion = (tokens: Token[], idx: number) => {
    const payload = tokens[idx].meta as SvgMotionPayload;
    return renderSvgMotionHtml(payload, accentColor);
  };

  md.block.ruler.before("paragraph", "svgMotion", tokenize, {
    alt: ["paragraph", "reference", "blockquote", "list"],
  });
};

export default markdownItSvgMotion;
