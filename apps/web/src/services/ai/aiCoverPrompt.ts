import type { AiMessage } from "./aiClient";
import { prepareDocument } from "./aiSelection";

export interface CoverLocalImage {
  dataUrl: string;
  width: number;
  height: number;
  name: string;
}

export type CoverImagePlacement = "backdrop" | "side";

export interface CoverGenerateInput {
  markdown: string;
  articleTitle: string;
  userNote?: string;
  regenerate?: boolean;
  fontFamily: string;
  fontLabel: string;
  logo?: Pick<CoverLocalImage, "width" | "height"> | null;
  image?: Pick<CoverLocalImage, "width" | "height"> | null;
  imagePlacement?: CoverImagePlacement;
  preference?: string;
}

export interface CoverRefineInput {
  currentLargeSvg: string;
  currentSquareSvg: string;
  instruction: string;
  fontFamily: string;
  logo?: Pick<CoverLocalImage, "width" | "height"> | null;
  image?: Pick<CoverLocalImage, "width" | "height"> | null;
  imagePlacement?: CoverImagePlacement;
}

export interface ParsedCoverOutput {
  largeSvg: string | null;
  squareSvg: string | null;
  hasLargeStart: boolean;
  hasSquareStart: boolean;
}

export const USER_LOGO_PLACEHOLDER = "__USER_LOGO__";
export const USER_IMAGE_PLACEHOLDER = "__USER_IMAGE__";

const COVER_DOC_LIMIT = 2000;

const COVER_SYSTEM_PROMPT = `你是资深视觉设计师，负责根据文章内容创作一套微信公众号双画布 SVG 封面：
1. 头条大图：严格 width="1175" height="500" viewBox="0 0 1175 500"（2.35:1）
2. 分享小图：严格 width="500" height="500" viewBox="0 0 500 500"（1:1）

【设计原则】
- 风格完全由文章主题、情绪与受众决定：色彩、明暗、构图、矢量图形与视觉语言自由发挥，不拘泥于固定模板。
- 手机端可读性：头条大图缩到约 350px 宽时一眼抓住重点；画面保持聚焦，不堆砌正文长段，确保所有文字对比度充足、不重叠、不被画布裁切。
- 1:1 小图可读性硬约束（500×500 画布在微信中常缩至约 60px 缩略图）：
  - 只保留 1 个核心视觉焦点（大字关键词或醒目图形），严禁塞入副标题、角标、英文小标签、日期、页脚或任何装饰性小字。
  - 小图中出现的任何 <text>，font-size 不得小于 72（主字建议 90–150，控制在 1–2 行短词内）；构图与排列方式自由，但宁可少字或纯图形，也绝不放缩略图看不清的小字。
- 视觉成套：2.35:1 大图与 1:1 小图保持同一色彩与视觉体系。

【技术规范】
- 仅使用标准纯 SVG 元素（rect/circle/ellipse/path/line/polygon/polyline/g/defs/linearGradient/radialGradient/clipPath/mask/pattern/filter/text/tspan/image），严禁 <script>、<foreignObject>、外部链接资源与事件属性。
- 所有 <text> 统一设置用户指定的 font-family，并显式指定 font-weight 与 fill。

【输出格式（严格遵守，不要输出任何额外解释或 Markdown 围栏）】
<large-svg>
<svg xmlns="http://www.w3.org/2000/svg" width="1175" height="500" viewBox="0 0 1175 500">...</svg>
</large-svg>
<square-svg>
<svg xmlns="http://www.w3.org/2000/svg" width="500" height="500" viewBox="0 0 500 500">...</svg>
</square-svg>`;

const describeAssets = (
  fontFamily: string,
  logo?: Pick<CoverLocalImage, "width" | "height"> | null,
  image?: Pick<CoverLocalImage, "width" | "height"> | null,
  imagePlacement: CoverImagePlacement = "side",
): string => {
  const lines: string[] = [
    `- 字体：所有 <text> 的 font-family 统一设为 ${fontFamily}`,
  ];

  if (logo) {
    const ratio = (logo.width / Math.max(1, logo.height)).toFixed(2);
    lines.push(
      `- 品牌 Logo：可使用 <image href="${USER_LOGO_PLACEHOLDER}" preserveAspectRatio="xMinYMid meet" ... />（原始宽高比 ${ratio}:1，注意与底色保持清晰对比）。`,
    );
  } else {
    lines.push("- 品牌 Logo：无，不要插入 Logo 占位。");
  }

  if (image) {
    const ratio = (image.width / Math.max(1, image.height)).toFixed(2);
    if (imagePlacement === "backdrop") {
      lines.push(
        `- 本地配图（铺满底图，原始宽高比 ${ratio}:1）：用 <image href="${USER_IMAGE_PLACEHOLDER}" x="0" y="0" width="1175" height="500" preserveAspectRatio="xMidYMid slice" /> 作为背景，配合遮罩或色调处理保证文字清晰可读；1:1 小图可按需裁切呼应或做纯排版延展。`,
      );
    } else {
      lines.push(
        `- 本地配图（右侧主视觉，原始宽高比 ${ratio}:1）：在大图右侧合理留出画幅放置 <image href="${USER_IMAGE_PLACEHOLDER}" preserveAspectRatio="xMidYMid meet" ... />，避免文字与配图主体互相遮挡；1:1 小图可自由延展。`,
      );
    }
  } else {
    lines.push("- 本地配图：无，请完全用 SVG 视觉图形与排版自由创作。");
  }

  return lines.join("\n");
};

export const buildCoverGenerateMessages = (
  input: CoverGenerateInput,
): AiMessage[] => {
  const { text, truncated } = prepareDocument(input.markdown, COVER_DOC_LIMIT);
  const parts = [
    `请根据下面这篇公众号文章，设计并生成一套 2.35:1 头条大图与 1:1 分享小图 SVG。`,
    `【当前文章标题】\n${input.articleTitle || "（未命名）"}`,
    `【资源参数】\n${describeAssets(input.fontFamily, input.logo, input.image, input.imagePlacement)}`,
  ];

  if (input.userNote?.trim()) {
    parts.push(`【作者本次特别要求】\n${input.userNote.trim()}`);
  }
  if (input.regenerate) {
    parts.push(
      `【重新生成要求】\n请彻底换一套全新的色彩体系、视觉风格与构图，不要重复上一版方案。`,
    );
  }
  if (input.preference?.trim()) {
    parts.push(`【作者长期风格偏好】\n${input.preference.trim()}`);
  }

  parts.push(
    `【文章正文${truncated ? "（前 2000 字摘录）" : ""}】\n${text.trim() || "（正文为空，请根据标题与特别要求创作）"}`,
  );

  return [
    { role: "system", content: COVER_SYSTEM_PROMPT },
    { role: "user", content: parts.join("\n\n") },
  ];
};

export const buildCoverRefineMessages = (
  input: CoverRefineInput,
): AiMessage[] => {
  const userContent = [
    `请基于当前两张封面 SVG，按用户的微调要求修改；未提及的部分保持连贯，继续严格输出 <large-svg> 和 <square-svg>。`,
    `【资源参数】\n${describeAssets(input.fontFamily, input.logo, input.image, input.imagePlacement)}`,
    `【用户微调要求】\n${input.instruction.trim()}`,
    `【当前大图 SVG】\n${input.currentLargeSvg}`,
    `【当前小图 SVG】\n${input.currentSquareSvg}`,
  ].join("\n\n");

  return [
    { role: "system", content: COVER_SYSTEM_PROMPT },
    { role: "user", content: userContent },
  ];
};

const extractSvgFromFragment = (fragment: string): string | null => {
  // 片段已限定在单个 <large-svg> / <square-svg> 内，贪婪匹配以保留嵌套图标 <svg>
  const match = fragment.match(/<svg\b[\s\S]*<\/svg>/i);
  return match ? match[0].trim() : null;
};

/** 从流式或完整输出中解析大图与小图 SVG，容忍模型偶发省略标签或包裹代码块 */
export const parseCoverSvgOutput = (raw: string): ParsedCoverOutput => {
  const hasLargeStart = /<large-svg>/i.test(raw);
  const hasSquareStart = /<square-svg>/i.test(raw);

  // 尚未输出任何闭合 </svg> 前直接返回，避免流式期间反复回溯扫描全文
  if (!/<\/svg>/i.test(raw)) {
    return {
      largeSvg: null,
      squareSvg: null,
      hasLargeStart: hasLargeStart || /<svg\b/i.test(raw),
      hasSquareStart,
    };
  }

  const largeTag = raw.match(/<large-svg>([\s\S]*?)<\/large-svg>/i);
  const squareTag = raw.match(/<square-svg>([\s\S]*?)<\/square-svg>/i);

  let largeSvg = largeTag ? extractSvgFromFragment(largeTag[1]) : null;
  let squareSvg = squareTag ? extractSvgFromFragment(squareTag[1]) : null;

  // 若模型省略了自定义标签，按出现顺序提取前两段完整 <svg>...</svg>
  if (!largeSvg || !squareSvg) {
    const allSvgs = raw.match(/<svg\b[\s\S]*?<\/svg>/gi) ?? [];
    if (!largeSvg && allSvgs[0]) largeSvg = allSvgs[0].trim();
    if (!squareSvg && allSvgs[1]) squareSvg = allSvgs[1].trim();
  }

  return {
    largeSvg,
    squareSvg,
    hasLargeStart: hasLargeStart || Boolean(largeSvg),
    hasSquareStart: hasSquareStart || Boolean(squareSvg),
  };
};
