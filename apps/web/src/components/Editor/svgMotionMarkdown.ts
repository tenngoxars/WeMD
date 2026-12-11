import type { SvgMotionPayload } from "@wemd/core";

export type SvgMotionTab = "expand" | "switch" | "flip" | "quiz";

export interface ExpandFormState {
  mode: "image" | "text";
  image1: string;
  image2: string;
  revealRatio: number;
  speed: "fast" | "normal" | "slow";
  showHint: boolean;
  borderless: boolean;
  tag: string;
  title: string;
  body: string;
}

export interface SwitchFormState {
  transition: "slide" | "fade";
  cycles: 1 | 2;
  indicator: "none" | "dots" | "counter";
  borderless: boolean;
  frames: Array<{ alt: string; src: string }>;
}

export interface FlipFormState {
  motion: "lift" | "slide" | "fade";
  cards: Array<{
    badge?: string;
    front: string;
    backTitle: string;
    backBody: string;
  }>;
}

export interface QuizFormState {
  speed: "smooth" | "snappy";
  graded: boolean;
  question: string;
  options: Array<{ label: string; correct: boolean; feedback: string }>;
}

const SPEED_TO_DUR: Record<ExpandFormState["speed"], string> = {
  fast: "0.35s",
  normal: "0.55s",
  slow: "0.8s",
};

const SPEED_TO_TOKEN: Record<ExpandFormState["speed"], string | null> = {
  fast: "快",
  normal: null,
  slow: "慢",
};

export function buildExpandPayload(form: ExpandFormState): SvgMotionPayload {
  const duration = SPEED_TO_DUR[form.speed];
  if (form.mode === "image") {
    const images = [
      {
        alt: "封面",
        src: form.image1.trim() || "https://img.wemd.app/example.jpg",
      },
      ...(form.image2.trim()
        ? [{ alt: "展开图", src: form.image2.trim() }]
        : []),
    ];
    return {
      kind: "expand",
      mode: "image",
      images,
      revealRatio: form.revealRatio,
      duration,
      showHint: form.showHint,
      hintText: "点击展开 ↓",
      borderless: form.borderless,
    };
  }
  return {
    kind: "expand",
    mode: "text",
    tag: form.tag.trim(),
    title: form.title.trim() || "点击查看完整内容",
    body: form.body.trim() || "在这里填写点击后才展开的正文说明。",
    duration,
    showHint: form.showHint,
  };
}

export function serializeExpandMarkdown(form: ExpandFormState): string {
  const args: string[] = [];
  const speedToken = SPEED_TO_TOKEN[form.speed];
  if (speedToken) args.push(speedToken);
  if (!form.showHint) args.push("无提示");

  if (form.mode === "image") {
    if (form.borderless) args.push("无圆角");
    if (!form.image2.trim() && Math.abs(form.revealRatio - 0.45) > 0.01) {
      args.push(`${Math.round(form.revealRatio * 100)}%`);
    }
    const lines = [
      `![封面](${form.image1.trim() || "https://img.wemd.app/example.jpg"})`,
      ...(form.image2.trim() ? [`![展开图](${form.image2.trim()})`] : []),
    ];
    const header = args.length
      ? `::: click-expand ${args.join(" ")}`
      : "::: click-expand";
    return `\n${header}\n${lines.join("\n")}\n:::\n`;
  }

  const titlePart = form.tag.trim()
    ? `${form.title.trim() || "点击查看完整内容"} | ${form.tag.trim()}`
    : form.title.trim() || "点击查看完整内容";
  const header = args.length
    ? `::: click-expand ${args.join(" ")}`
    : "::: click-expand";
  const body = form.body.trim() || "在这里填写点击后才展开的正文说明。";
  return `\n${header}\n${titlePart}\n${body}\n:::\n`;
}

export function buildSwitchPayload(form: SwitchFormState): SvgMotionPayload {
  const validFrames = form.frames
    .map((f, idx) => ({
      alt: f.alt.trim() || `图 ${idx + 1}`,
      src: f.src.trim(),
    }))
    .filter((f) => f.src.length > 0);
  const frames =
    validFrames.length >= 2
      ? validFrames
      : [
          { alt: "图 1", src: "https://img.wemd.app/example.jpg" },
          { alt: "图 2", src: "https://wemd.app/og-image.png" },
        ];
  return {
    kind: "switch",
    frames,
    transition: form.transition,
    cycles: form.cycles,
    indicator: form.indicator,
    duration: "0.45s",
    borderless: form.borderless,
  };
}

export function serializeSwitchMarkdown(form: SwitchFormState): string {
  const args: string[] = [];
  if (form.transition === "fade") args.push("淡入");
  if (form.cycles === 1) args.push("单次");
  if (form.transition === "fade" && form.indicator !== "dots") {
    args.push(form.indicator === "none" ? "无提示" : "页码");
  }
  if (form.borderless) args.push("无圆角");

  const lines = form.frames
    .filter((f) => f.src.trim().length > 0)
    .map((f, idx) => `![${f.alt.trim() || `图 ${idx + 1}`}](${f.src.trim()})`);
  const safeLines =
    lines.length >= 2
      ? lines
      : [
          "![图 1](https://img.wemd.app/example.jpg)",
          "![图 2](https://wemd.app/og-image.png)",
        ];

  const header = args.length
    ? `::: click-switch ${args.join(" ")}`
    : "::: click-switch";
  return `\n${header}\n${safeLines.join("\n")}\n:::\n`;
}

export function buildFlipPayload(form: FlipFormState): SvgMotionPayload {
  const cards = form.cards
    .filter((c) => c.front.trim().length > 0 && c.backBody.trim().length > 0)
    .map((c, idx) => ({
      badge: c.badge?.trim() || String(idx + 1).padStart(2, "0"),
      front: c.front.trim(),
      backTitle: c.backTitle.trim(),
      backBody: c.backBody.trim(),
    }));
  return {
    kind: "flip",
    motion: form.motion,
    cards:
      cards.length > 0
        ? cards
        : [
            {
              badge: "01",
              front: "点击翻开查看详情",
              backTitle: "",
              backBody: "在这里填写翻面后显示的内容。",
            },
          ],
  };
}

export function serializeFlipMarkdown(form: FlipFormState): string {
  const args: string[] = [];
  if (form.motion === "slide") args.push("左滑");
  else if (form.motion === "fade") args.push("淡出");

  const validCards = form.cards.filter(
    (c) => c.front.trim().length > 0 && c.backBody.trim().length > 0,
  );
  const safeCards =
    validCards.length > 0
      ? validCards
      : [
          {
            badge: "",
            front: "点击翻开查看详情",
            backTitle: "",
            backBody: "在这里填写翻面后显示的内容。",
          },
        ];
  const lines = safeCards.map((c, idx) => {
    const defaultBadge = String(idx + 1).padStart(2, "0");
    const customBadge = c.badge?.trim() || "";
    const hasCustomBadge = Boolean(customBadge && customBadge !== defaultBadge);
    if (hasCustomBadge) {
      return `- ${c.front.trim()} | ${c.backTitle.trim()} | ${c.backBody.trim()} | ${customBadge}`;
    }
    return c.backTitle.trim()
      ? `- ${c.front.trim()} | ${c.backTitle.trim()} | ${c.backBody.trim()}`
      : `- ${c.front.trim()} | ${c.backBody.trim()}`;
  });
  const header = args.length
    ? `::: click-flip ${args.join(" ")}`
    : "::: click-flip";
  return `\n${header}\n${lines.join("\n")}\n:::\n`;
}

export function buildQuizPayload(form: QuizFormState): SvgMotionPayload {
  const options = form.options
    .filter((o) => o.label.trim().length > 0)
    .map((o) => ({
      label: o.label.trim(),
      correct: form.graded ? o.correct : false,
      feedback: o.feedback.trim(),
    }));
  const safeOptions =
    options.length >= 2
      ? options
      : [
          { label: "选项 A", correct: false, feedback: "已选择" },
          { label: "选项 B", correct: form.graded, feedback: "已选择" },
        ];
  return {
    kind: "quiz",
    speed: form.speed,
    graded: form.graded && safeOptions.some((o) => o.correct),
    question: form.question.trim() || "选出你的选项",
    options: safeOptions,
  };
}

export function serializeQuizMarkdown(form: QuizFormState): string {
  const args: string[] = [];
  if (form.speed === "snappy") args.push("干脆");
  const question = form.question.trim() || "选出你的选项";
  const validOptions = form.options.filter((o) => o.label.trim().length > 0);
  const safeOptions =
    validOptions.length >= 2
      ? validOptions
      : [
          { label: "选项 A", correct: false, feedback: "已选择" },
          { label: "选项 B", correct: form.graded, feedback: "已选择" },
        ];
  const lines = safeOptions.map((o) => {
    const checked = form.graded && o.correct ? "x" : " ";
    return `- [${checked}] ${o.label.trim()}${
      o.feedback.trim() ? ` | ${o.feedback.trim()}` : ""
    }`;
  });
  const headerArgs = [...args, question].join(" ");
  return `\n::: click-quiz ${headerArgs}\n${lines.join("\n")}\n:::\n`;
}
