/**
 * 公众号原生 SVG SMIL 互动动效渲染器（纯函数，无 DOM 依赖）
 *
 * 严格遵守 wechatjs/verify-article-structure-spec：
 * - 零 id / 零 url(#...) / 零 <foreignObject> / 零 <script> / 零 <style>
 * - 零 position / 零 !important / 零 img opacity:0
 * - 全部交互用 begin="click" + 苹果贝塞尔缓动曲线
 * - 交互容器外层挂 data-mode="svg"，宽推/横滑容器挂 data-ignore-width="1"
 */

export interface SvgMotionPalette {
  accent: string;
  accentSoft: string;
  accentBorder: string;
  accentText: string;
  surface: string;
  cardBg: string;
  ink: string;
  muted: string;
  hairline: string;
  danger: string;
  dangerSoft: string;
  dangerBorder: string;
}

export interface ExpandImageMotion {
  kind: "expand";
  mode: "image";
  images: Array<{ alt: string; src: string }>;
  revealRatio: number;
  duration: string;
  showHint: boolean;
  hintText: string;
  borderless: boolean;
}

export interface ExpandTextMotion {
  kind: "expand";
  mode: "text";
  tag: string;
  title: string;
  body: string;
  footnote?: string;
  duration: string;
  showHint: boolean;
}

export type ClickExpandMotion = ExpandImageMotion | ExpandTextMotion;

export interface ClickSwitchMotion {
  kind: "switch";
  frames: Array<{ alt: string; src: string }>;
  transition: "slide" | "fade";
  cycles: 1 | 2;
  indicator: "none" | "dots" | "counter";
  duration: string;
  borderless: boolean;
}

export interface FlipCardsMotion {
  kind: "flip";
  motion: "lift" | "slide" | "fade";
  cards: Array<{
    badge: string;
    front: string;
    backTitle: string;
    backBody: string;
  }>;
}

export interface ClickQuizMotion {
  kind: "quiz";
  speed: "smooth" | "snappy";
  graded: boolean;
  question: string;
  options: Array<{
    label: string;
    correct: boolean;
    feedback: string;
  }>;
}

export type ClickFlipMotion = FlipCardsMotion;

export type SvgMotionPayload =
  | ClickExpandMotion
  | ClickSwitchMotion
  | FlipCardsMotion
  | ClickQuizMotion;

const FONT_STACK =
  "-apple-system, BlinkMacSystemFont, 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', sans-serif";
const EASE_OUT = "0.22 1 0.36 1";
const DEFAULT_ACCENT = "#07C160";

function escXml(str: string): string {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function sanitizeBgUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (/^(?:javascript|vbscript|data):/i.test(trimmed)) {
    return "";
  }
  const encoded = trimmed
    .replace(/\\/g, "%5C")
    .replace(/'/g, "%27")
    .replace(/"/g, "%22")
    .replace(/\(/g, "%28")
    .replace(/\)/g, "%29");
  return escXml(encoded);
}

function parseRgb(color?: string): [number, number, number] | null {
  if (!color) return null;
  const trimmed = color.trim();
  const hex3 = /^#([0-9a-f]{3})$/i.exec(trimmed);
  if (hex3) {
    const [r, g, b] = hex3[1].split("").map((c) => parseInt(c + c, 16));
    return [r, g, b];
  }
  const hex6 = /^#([0-9a-f]{6})$/i.exec(trimmed);
  if (hex6) {
    return [
      parseInt(hex6[1].slice(0, 2), 16),
      parseInt(hex6[1].slice(2, 4), 16),
      parseInt(hex6[1].slice(4, 6), 16),
    ];
  }
  const rgb = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(trimmed);
  if (rgb) {
    return [
      Math.min(255, Number(rgb[1])),
      Math.min(255, Number(rgb[2])),
      Math.min(255, Number(rgb[3])),
    ];
  }
  return null;
}

function toHex(r: number, g: number, b: number): string {
  const clamp = (n: number) =>
    Math.max(0, Math.min(255, Math.round(n)))
      .toString(16)
      .padStart(2, "0");
  return `#${clamp(r)}${clamp(g)}${clamp(b)}`;
}

function mixRgb(
  a: [number, number, number],
  b: [number, number, number],
  ratioB: number,
): [number, number, number] {
  const ratioA = 1 - ratioB;
  return [
    a[0] * ratioA + b[0] * ratioB,
    a[1] * ratioA + b[1] * ratioB,
    a[2] * ratioA + b[2] * ratioB,
  ];
}

export function resolveSvgMotionPalette(
  accentColor?: string,
): SvgMotionPalette {
  const rgb = parseRgb(accentColor) ?? parseRgb(DEFAULT_ACCENT)!;
  const accent = toHex(rgb[0], rgb[1], rgb[2]);
  const white: [number, number, number] = [255, 255, 255];
  const black: [number, number, number] = [18, 24, 30];
  const soft = mixRgb(rgb, white, 0.9);
  const border = mixRgb(rgb, white, 0.65);
  const luminance = (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) / 255;
  const textRgb = luminance > 0.52 ? mixRgb(rgb, black, 0.42) : rgb;

  return {
    accent,
    accentSoft: toHex(soft[0], soft[1], soft[2]),
    accentBorder: toHex(border[0], border[1], border[2]),
    accentText: toHex(textRgb[0], textRgb[1], textRgb[2]),
    surface: "#F8FAFC",
    cardBg: "#FFFFFF",
    ink: "#18181B",
    muted: "#64748B",
    hairline: "#E4E7EB",
    danger: "#DC2626",
    dangerSoft: "#FEF2F2",
    dangerBorder: "#FECACA",
  };
}

function charUnits(ch: string): number {
  if (/[\u2E80-\u9FFF\uF900-\uFAFF\uFE30-\uFE4F\uFF00-\uFFEF]/.test(ch)) {
    return 1.0;
  }
  if (ch === " ") return 0.32;
  if (/[A-Z]/.test(ch)) return 0.66;
  if (/[0-9]/.test(ch)) return 0.56;
  if (/[ilIjtfr.,:;!|']/.test(ch)) return 0.34;
  if (/[mwMW]/.test(ch)) return 0.82;
  return 0.54;
}

function measureUnits(text: string): number {
  let total = 0;
  for (const ch of text) total += charUnits(ch);
  return total;
}

export function wrapSvgText(text: string, maxUnits: number): string[] {
  const paragraphs = String(text ?? "").split(/\n/);
  const lines: string[] = [];
  for (const para of paragraphs) {
    if (!para.trim()) {
      lines.push("");
      continue;
    }
    const tokens = para.match(/[A-Za-z0-9._:/-]+|\s+|./gu) || [];
    let current = "";
    let units = 0;
    const pushCharByChar = (longToken: string) => {
      for (const ch of longToken) {
        const cw = charUnits(ch);
        if (units + cw > maxUnits && current.length > 0) {
          lines.push(current.trimEnd());
          current = ch;
          units = cw;
        } else {
          current += ch;
          units += cw;
        }
      }
    };

    for (const token of tokens) {
      const w = measureUnits(token);
      if (w > maxUnits) {
        if (current.length > 0) {
          lines.push(current.trimEnd());
          current = "";
          units = 0;
        }
        pushCharByChar(token);
      } else if (units + w > maxUnits && current.length > 0) {
        lines.push(current.trimEnd());
        current = /^\s+$/.test(token) ? "" : token;
        units = /^\s+$/.test(token) ? 0 : w;
      } else {
        current += token;
        units += w;
      }
    }
    if (current) lines.push(current.trimEnd());
  }
  return lines;
}

function renderTspans(
  lines: string[],
  x: number,
  startY: number,
  lineHeight: number,
): string {
  return lines
    .map((line, idx) => {
      const yAttr = idx === 0 ? `y="${startY}"` : `dy="${lineHeight}"`;
      const content = line === "" ? "&#160;" : escXml(line);
      return `<tspan x="${x}" ${yAttr}>${content}</tspan>`;
    })
    .join("");
}

export function renderClickExpandHtml(
  data: ClickExpandMotion,
  palette: SvgMotionPalette,
): string {
  const W = 680;
  const dur = data.duration || "0.55s";

  if (data.mode === "image") {
    const first = data.images[0];
    const second = data.images[1];
    const H1 = second ? 382 : 680;
    const H2 = second ? 382 : 0;
    const totalH = H1 + H2;
    const ratio = second
      ? H1 / totalH
      : Math.min(0.75, Math.max(0.25, data.revealRatio || 0.45));
    const startPct = (ratio * 100).toFixed(2);
    const closedH = Math.round(totalH * ratio);

    const hintY = Math.max(24, closedH - 56);
    const hintText = data.hintText || "点击展开 ↓";
    const hintW = Math.max(132, Math.round(measureUnits(hintText) * 15 + 40));

    const hintSvg = data.showHint
      ? `<g data-wemd-motion-role="hint"><rect x="${(W - hintW) / 2}" y="${hintY}" width="${hintW}" height="38" rx="19" fill="#09090B" fill-opacity="0.62" stroke="#FFFFFF" stroke-opacity="0.28" stroke-width="1" /><text x="${W / 2}" y="${hintY + 24.5}" text-anchor="middle" font-size="15" font-weight="600" fill="#FFFFFF" font-family="${FONT_STACK}">${escXml(hintText)}</text></g>`
      : "";

    const firstUrl = sanitizeBgUrl(first.src);
    const topSvg = `<svg viewBox="0 0 ${W} ${H1}" style="display: block; width: 100%; background-color: ${palette.surface}; background-image: url('${firstUrl}'); background-size: cover; background-position: center; background-repeat: no-repeat; pointer-events: none;" xmlns="http://www.w3.org/2000/svg">${hintSvg}</svg>`;

    const secondUrl = second ? sanitizeBgUrl(second.src) : "";
    const bottomSvg = second
      ? `<svg viewBox="0 0 ${W} ${H2}" style="display: block; width: 100%; background-color: ${palette.surface}; background-image: url('${secondUrl}'); background-size: cover; background-position: center; background-repeat: no-repeat; pointer-events: none;" xmlns="http://www.w3.org/2000/svg"></svg>`
      : "";

    const propperSvg = `<svg data-wemd-motion-role="propper" width="${startPct}%" viewBox="0 0 ${W} ${totalH}" style="display: block; overflow: visible; transform: rotateZ(0deg); cursor: pointer; -webkit-tap-highlight-color: transparent;" xmlns="http://www.w3.org/2000/svg"><animate attributeName="width" values="100%;${startPct}%" dur="0.001s" fill="freeze" restart="never" /><animate attributeName="width" values="${startPct}%;100%" dur="${dur}" calcMode="spline" keyTimes="0;1" keySplines="${EASE_OUT}" begin="click" fill="freeze" restart="never" /><set attributeName="pointer-events" to="none" begin="click" fill="freeze" /><rect x="0" y="0" width="2800" height="${totalH}" fill="#000000" fill-opacity="0" /></svg>`;

    const radius = data.borderless ? "0" : "14px";
    return `<section data-mode="svg" data-ignore-width="1" data-wemd-motion="expand" style="margin: 16px 0; overflow: hidden; border-radius: ${radius};"><section data-wemd-motion-role="visual" style="height: 0; overflow: visible; pointer-events: none;">${topSvg}${bottomSvg}</section>${propperSvg}</section>`;
  }

  // 文字卡片展开
  const padX = 32;
  const hasTag = Boolean(data.tag.trim());
  const titleLines = wrapSvgText(data.title, data.showHint ? 16.5 : 22.5);
  const titleLineHeight = 36;
  const titleVisualH = 26 + (titleLines.length - 1) * titleLineHeight;
  const closedH = hasTag
    ? Math.max(108, 28 + 14 + 12 + titleVisualH + 26)
    : Math.max(92, titleVisualH + 56);
  const titleStartY = hasTag
    ? 78
    : Math.round((closedH - titleVisualH) / 2 + 22);
  const bodyLines = wrapSvgText(data.body, 25.5);
  const bodyStartY = closedH + 46;
  const bodyHeight = Math.max(1, bodyLines.length) * 40;
  const footerY = bodyStartY + bodyHeight + 16;
  const openH = footerY + (data.footnote ? 42 : 20);
  const startPct = ((closedH / openH) * 100).toFixed(2);
  const badgeW = 140;
  const badgeX = W - padX - badgeW;
  const badgeY = Math.round((closedH - 36) / 2);

  const tagSvg = hasTag
    ? `<text x="${padX}" y="40" font-size="14" font-weight="600" fill="${palette.accentText}" font-family="${FONT_STACK}">${escXml(data.tag.trim())}</text>`
    : "";

  const badgeSvg = data.showHint
    ? `<g data-wemd-motion-role="hint"><rect x="${badgeX}" y="${badgeY}" width="${badgeW}" height="36" rx="18" fill="${palette.cardBg}" stroke="${palette.hairline}" stroke-width="1.2" /><text x="${badgeX + badgeW / 2}" y="${badgeY + 23.5}" text-anchor="middle" font-size="15" font-weight="600" fill="${palette.accentText}" font-family="${FONT_STACK}">点击展开 ↓</text></g>`
    : "";

  const footnoteSvg = data.footnote
    ? `<text x="${padX}" y="${footerY + 12}" font-size="18" fill="${palette.muted}" font-family="${FONT_STACK}">${escXml(data.footnote)}</text>`
    : "";

  const visualSvg = `<svg viewBox="0 0 ${W} ${openH}" style="display: block; width: 100%; pointer-events: none;" xmlns="http://www.w3.org/2000/svg"><rect x="0" y="0" width="${W}" height="${openH}" fill="${palette.surface}" />${tagSvg}<text font-size="26" font-weight="700" fill="${palette.ink}" font-family="${FONT_STACK}">${renderTspans(titleLines, padX, titleStartY, titleLineHeight)}</text>${badgeSvg}<line x1="${padX}" y1="${closedH + 4}" x2="${W - padX}" y2="${closedH + 4}" stroke="${palette.hairline}" stroke-width="1.2" /><text font-size="24" fill="${palette.ink}" font-family="${FONT_STACK}">${renderTspans(bodyLines, padX, bodyStartY, 40)}</text>${footnoteSvg}</svg>`;

  const propperSvg = `<svg data-wemd-motion-role="propper" width="${startPct}%" viewBox="0 0 ${W} ${openH}" style="display: block; overflow: visible; transform: rotateZ(0deg); cursor: pointer; -webkit-tap-highlight-color: transparent;" xmlns="http://www.w3.org/2000/svg"><animate attributeName="width" values="100%;${startPct}%" dur="0.001s" fill="freeze" restart="never" /><animate attributeName="width" values="${startPct}%;100%" dur="${dur}" calcMode="spline" keyTimes="0;1" keySplines="${EASE_OUT}" begin="click" fill="freeze" restart="never" /><set attributeName="pointer-events" to="none" begin="click" fill="freeze" /><rect x="0" y="0" width="2800" height="${openH}" fill="#000000" fill-opacity="0" /></svg>`;

  return `<section data-mode="svg" data-ignore-width="1" data-wemd-motion="expand" style="margin: 16px 0; overflow: hidden; border-radius: 14px; border: 1px solid ${palette.hairline}; background-color: ${palette.surface}; box-sizing: border-box;"><section data-wemd-motion-role="visual" style="height: 0; overflow: visible; pointer-events: none;">${visualSvg}</section>${propperSvg}</section>`;
}

export function renderClickSwitchHtml(
  data: ClickSwitchMotion,
  palette: SvgMotionPalette,
): string {
  const frames = data.frames;
  const W = 680;
  const H = 382;
  const dur = data.duration || "0.45s";
  const total = frames.length;
  const sequence: Array<{ alt: string; src: string; originIdx: number }> = [];
  for (let c = 0; c < data.cycles; c++) {
    for (let i = 0; i < total; i++) {
      sequence.push({ ...frames[i], originIdx: i });
    }
  }
  const seqLen = sequence.length;
  const radius = data.borderless ? "0" : "14px";

  const renderIndicator = (frame: { alt: string; originIdx: number }) => {
    if (data.indicator === "none") return "";
    const activeIdx = frame.originIdx;
    if (data.indicator === "dots") {
      const gap = 22;
      const startX = W / 2 - ((total - 1) * gap) / 2;
      const pillW = Math.max(84, (total - 1) * gap + 44);
      const cy = H - 28;
      const dots = frames
        .map((_, i) => {
          const cx = startX + i * gap;
          const active = i === activeIdx;
          return `<circle cx="${cx}" cy="${cy}" r="${active ? 5.5 : 4}" fill="#FFFFFF" fill-opacity="${active ? "1" : "0.4"}" />`;
        })
        .join("");
      return `<rect x="${(W - pillW) / 2}" y="${cy - 14}" width="${pillW}" height="28" rx="14" fill="#09090B" fill-opacity="0.52" />${dots}`;
    }

    const text = frame.alt.trim()
      ? `${activeIdx + 1}/${total} · ${frame.alt.trim()}`
      : `${activeIdx + 1}/${total}`;
    const pillW = Math.min(
      W - 40,
      Math.max(96, Math.round(measureUnits(text) * 15 + 36)),
    );
    return `<rect x="20" y="${H - 54}" width="${pillW}" height="34" rx="17" fill="#09090B" fill-opacity="0.58" /><text x="${20 + pillW / 2}" y="${H - 31.5}" text-anchor="middle" font-size="14" font-weight="600" fill="#FFFFFF" font-family="${FONT_STACK}">${escXml(text)}</text>`;
  };

  if (data.transition === "slide") {
    const slidesHtml = sequence
      .map((frame, seqIdx) => {
        const isLast = seqIdx === seqLen - 1;
        const bgUrl = sanitizeBgUrl(frame.src);
        const frameAttr = `data-wemd-motion-frame="${frame.originIdx}"`;
        if (isLast) {
          return `<svg ${frameAttr} viewBox="0 0 ${W} ${H}" style="display: block; width: 100%; flex-shrink: 0; background-color: ${palette.surface}; background-image: url('${bgUrl}'); background-size: cover; background-position: center; background-repeat: no-repeat;" xmlns="http://www.w3.org/2000/svg"></svg>`;
        }
        return `<svg ${frameAttr} width="100%" style="display: block; flex-shrink: 0; background-color: ${palette.surface}; background-image: url('${bgUrl}'); background-size: cover; background-position: right center; background-repeat: no-repeat; cursor: pointer; -webkit-tap-highlight-color: transparent;" xmlns="http://www.w3.org/2000/svg"><animate attributeName="width" values="100%;0%" dur="${dur}" calcMode="spline" keyTimes="0;1" keySplines="${EASE_OUT}" begin="click" fill="freeze" restart="never" /><set attributeName="pointer-events" to="none" begin="click" fill="freeze" /></svg>`;
      })
      .join("");

    return `<section data-mode="svg" data-ignore-width="1" data-wemd-motion="switch" style="margin: 16px 0; overflow: hidden; border-radius: ${radius};"><section style="display: flex; align-items: stretch; width: 100%;">${slidesHtml}</section></section>`;
  }

  const renderFadeSvg = (
    frame: { alt: string; src: string; originIdx: number },
    isLast: boolean,
  ) => {
    const bgUrl = sanitizeBgUrl(frame.src);
    const anim = isLast
      ? ""
      : `<animate attributeName="opacity" from="1" to="0" dur="${dur}" calcMode="spline" keyTimes="0;1" keySplines="${EASE_OUT}" begin="click" fill="freeze" restart="never" /><set attributeName="pointer-events" to="none" begin="click" fill="freeze" />`;
    return `<svg data-wemd-motion-frame="${frame.originIdx}" viewBox="0 0 ${W} ${H}" style="display: block; width: 100%; background-color: ${palette.surface}; background-image: url('${bgUrl}'); background-size: cover; background-position: center; background-repeat: no-repeat; ${isLast ? "" : "cursor: pointer;"} -webkit-tap-highlight-color: transparent;" xmlns="http://www.w3.org/2000/svg">${anim}<rect x="0" y="0" width="${W}" height="${H}" fill="#000000" fill-opacity="0" />${renderIndicator(frame)}</svg>`;
  };

  const overlays = sequence
    .slice(0, -1)
    .reverse()
    .map(
      (frame) =>
        `<section style="height: 0; overflow: visible; transform: rotateZ(0deg);">${renderFadeSvg(frame, false)}</section>`,
    )
    .join("");
  const base = renderFadeSvg(sequence[seqLen - 1], true);

  return `<section data-mode="svg" data-wemd-motion="switch" style="margin: 16px 0; overflow: hidden; border-radius: ${radius};">${overlays}${base}</section>`;
}

export function renderClickQuizHtml(
  data: ClickQuizMotion,
  palette: SvgMotionPalette,
): string {
  const W = 680;
  const dur = data.speed === "snappy" ? "0.12s" : "0.28s";
  const padX = 32;
  const qLines = wrapSvgText(data.question, 22);
  const qLineH = 40;
  const qStartY = 76;
  const optionGap = 14;
  const letters = ["A", "B", "C", "D", "E", "F"];
  let curY = qStartY + qLines.length * qLineH + 14;

  const optionsSvg = data.options
    .map((opt, idx) => {
      const labelLines = wrapSvgText(opt.label, 20);
      const hasFeedback = Boolean(opt.feedback.trim());
      const fbLines = hasFeedback ? wrapSvgText(opt.feedback, 26) : [];
      const labelLineH = 30;
      const fbLineH = 24;
      const labelAscent = 18.5;
      const labelDescent = 3.5;
      const fbAscent = 14.5;
      const fbDescent = 2.5;
      const labelBlockH =
        labelAscent + (labelLines.length - 1) * labelLineH + labelDescent;
      const fbBlockH = hasFeedback
        ? fbAscent + (fbLines.length - 1) * fbLineH + fbDescent
        : 0;
      const blockGap = hasFeedback ? 11 : 0;
      const revContentH = labelBlockH + blockGap + fbBlockH;
      const optionH = Math.max(
        hasFeedback ? 86 : 76,
        Math.ceil(revContentH + 36),
      );
      const y = curY;
      curY += optionH + optionGap;

      // 未开启判断对错时全部用主题色柔和点亮，不显示红色叉号
      const isNegative = data.graded && !opt.correct;
      const revBg = isNegative ? palette.dangerSoft : palette.accentSoft;
      const revBorder = isNegative ? palette.dangerBorder : palette.accent;
      const revBadgeBg = isNegative ? palette.danger : palette.accent;
      const revText = isNegative ? palette.danger : palette.accentText;
      const revSymbol = data.graded ? (opt.correct ? "✓" : "×") : "✓";

      const revVisualTop = y + (optionH - revContentH) / 2;
      const revLabelY = revVisualTop + labelAscent;
      const revFbY = revVisualTop + labelBlockH + blockGap + fbAscent;
      const coverLabelStartY = y + (optionH - labelBlockH) / 2 + labelAscent;
      const fbSvg = hasFeedback
        ? `<text font-size="17" font-weight="500" fill="${revText}" font-family="${FONT_STACK}">${renderTspans(fbLines, padX + 64, revFbY, fbLineH)}</text>`
        : "";

      return `<g><rect x="${padX}" y="${y}" width="${W - padX * 2}" height="${optionH}" rx="14" fill="${revBg}" stroke="${revBorder}" stroke-width="1.8" /><circle cx="${padX + 34}" cy="${y + optionH / 2}" r="16" fill="${revBadgeBg}" /><text x="${padX + 34}" y="${y + optionH / 2 + 6}" text-anchor="middle" font-size="18" font-weight="700" fill="#FFFFFF" font-family="${FONT_STACK}">${revSymbol}</text><text font-size="22" font-weight="600" fill="${palette.ink}" font-family="${FONT_STACK}">${renderTspans(labelLines, padX + 64, revLabelY, labelLineH)}</text>${fbSvg}<g data-wemd-motion-role="cover" style="cursor: pointer;"><animate attributeName="opacity" from="1" to="0" dur="${dur}" calcMode="spline" keyTimes="0;1" keySplines="${EASE_OUT}" begin="click" fill="freeze" restart="never" /><set attributeName="pointer-events" to="none" begin="click" fill="freeze" /><rect x="${padX}" y="${y}" width="${W - padX * 2}" height="${optionH}" rx="14" fill="${palette.cardBg}" stroke="${palette.hairline}" stroke-width="1.3" /><circle cx="${padX + 34}" cy="${y + optionH / 2}" r="16" fill="${palette.surface}" stroke="${palette.hairline}" stroke-width="1.3" /><text x="${padX + 34}" y="${y + optionH / 2 + 5.5}" text-anchor="middle" font-size="16" font-weight="700" fill="${palette.muted}" font-family="${FONT_STACK}">${letters[idx] || idx + 1}</text><text font-size="22" font-weight="500" fill="${palette.ink}" font-family="${FONT_STACK}">${renderTspans(labelLines, padX + 64, coverLabelStartY, labelLineH)}</text><circle cx="${W - padX - 28}" cy="${y + optionH / 2}" r="8" fill="none" stroke="${palette.hairline}" stroke-width="1.6" /></g></g>`;
    })
    .join("");

  const totalH = curY + 18;
  return `<section data-mode="svg" data-wemd-motion="flip" style="margin: 16px 0;"><svg viewBox="0 0 ${W} ${totalH}" style="display: block; width: 100%; -webkit-tap-highlight-color: transparent;" xmlns="http://www.w3.org/2000/svg"><rect x="1" y="1" width="${W - 2}" height="${totalH - 2}" rx="18" fill="${palette.surface}" stroke="${palette.hairline}" stroke-width="1.5" /><text x="${padX}" y="38" font-size="14" fill="${palette.muted}" font-family="${FONT_STACK}">轻点选择</text><text font-size="26" font-weight="700" fill="${palette.ink}" font-family="${FONT_STACK}">${renderTspans(qLines, padX, qStartY, qLineH)}</text>${optionsSvg}</svg></section>`;
}

export function renderClickFlipHtml(
  data: FlipCardsMotion,
  palette: SvgMotionPalette,
): string {
  const W = 680;
  const dur = "0.34s";
  const transformAnim =
    data.motion === "lift"
      ? `<animateTransform attributeName="transform" type="translate" from="0 0" to="0 -14" dur="${dur}" calcMode="spline" keyTimes="0;1" keySplines="${EASE_OUT}" begin="click" fill="freeze" restart="never" />`
      : data.motion === "slide"
        ? `<animateTransform attributeName="transform" type="translate" from="0 0" to="-36 0" dur="${dur}" calcMode="spline" keyTimes="0;1" keySplines="${EASE_OUT}" begin="click" fill="freeze" restart="never" />`
        : "";

  const gap = 16;
  const colW = (W - gap) / 2;
  const padX = 24;
  const prepared = data.cards.map((card, idx) => {
    const frontLines = wrapSvgText(card.front, 11.5);
    const hasBackTitle = Boolean(card.backTitle.trim());
    const backTitleLines = hasBackTitle ? wrapSvgText(card.backTitle, 12) : [];
    const backBodyLines = wrapSvgText(card.backBody, 13.5);
    const frontNeedH = 92 + frontLines.length * 34 + 60;
    const backNeedH =
      68 +
      (hasBackTitle ? backTitleLines.length * 32 + 12 : 0) +
      backBodyLines.length * 30 +
      24;
    return {
      badge: card.badge.trim() || String(idx + 1).padStart(2, "0"),
      frontLines,
      hasBackTitle,
      backTitleLines,
      backBodyLines,
      minH: Math.max(222, frontNeedH, backNeedH),
    };
  });

  const rows: Array<{ chunk: typeof prepared; rowH: number }> = [];
  for (let i = 0; i < prepared.length; i += 2) {
    const chunk = prepared.slice(i, i + 2);
    rows.push({ chunk, rowH: Math.max(...chunk.map((c) => c.minH)) });
  }

  let curY = 2;
  const markup: string[] = [];
  for (const row of rows) {
    row.chunk.forEach((c, colIdx) => {
      const x = colIdx === 0 ? 1 : colW + gap - 1;
      const w = row.chunk.length === 1 ? W - 2 : colW - 1;
      const h = row.rowH;
      const pillW = Math.min(
        w - padX * 2,
        Math.max(46, Math.round(measureUnits(c.badge) * 14 + 26)),
      );
      const backTitleSvg = c.hasBackTitle
        ? `<text font-size="22" font-weight="700" fill="${palette.ink}" font-family="${FONT_STACK}">${renderTspans(c.backTitleLines, x + padX, curY + 76, 32)}</text>`
        : "";
      const backBodyStartY = c.hasBackTitle
        ? curY + 76 + c.backTitleLines.length * 32 + 10
        : curY + 78;

      markup.push(
        `<g><rect x="${x}" y="${curY}" width="${w}" height="${h}" rx="18" fill="${palette.cardBg}" stroke="${palette.accent}" stroke-width="1.8" /><rect x="${x + padX}" y="${curY + 22}" width="${pillW}" height="24" rx="12" fill="${palette.accentSoft}" /><text x="${x + padX + pillW / 2}" y="${curY + 38.5}" text-anchor="middle" font-size="13" font-weight="700" fill="${palette.accentText}" font-family="${FONT_STACK}">${escXml(c.badge)}</text>${backTitleSvg}<text font-size="19" fill="${palette.muted}" font-family="${FONT_STACK}">${renderTspans(c.backBodyLines, x + padX, backBodyStartY, 30)}</text><g data-wemd-motion-role="cover" style="cursor: pointer;"><animate attributeName="opacity" from="1" to="0" dur="${dur}" calcMode="spline" keyTimes="0;1" keySplines="${EASE_OUT}" begin="click" fill="freeze" restart="never" />${transformAnim}<set attributeName="pointer-events" to="none" begin="click" fill="freeze" /><rect x="${x}" y="${curY}" width="${w}" height="${h}" rx="18" fill="${palette.surface}" stroke="${palette.hairline}" stroke-width="1.5" /><text x="${x + padX}" y="${curY + 58}" font-size="40" font-weight="800" fill="${palette.accent}" fill-opacity="0.22" font-family="${FONT_STACK}">${escXml(c.badge)}</text><circle cx="${x + w - padX - 8}" cy="${curY + 34}" r="5" fill="${palette.accent}" /><text font-size="23" font-weight="700" fill="${palette.ink}" font-family="${FONT_STACK}">${renderTspans(c.frontLines, x + padX, curY + 104, 34)}</text><rect x="${x + padX}" y="${curY + h - 50}" width="110" height="32" rx="16" fill="${palette.cardBg}" stroke="${palette.hairline}" stroke-width="1.1" /><text x="${x + padX + 55}" y="${curY + h - 29}" text-anchor="middle" font-size="14" font-weight="600" fill="${palette.accentText}" font-family="${FONT_STACK}">点击翻面 ↗</text></g></g>`,
      );
    });
    curY += row.rowH + gap;
  }

  const totalH = Math.max(230, curY - gap + 2);
  return `<section data-mode="svg" data-wemd-motion="flip" style="margin: 16px 0;"><svg viewBox="0 0 ${W} ${totalH}" style="display: block; width: 100%; -webkit-tap-highlight-color: transparent;" xmlns="http://www.w3.org/2000/svg">${markup.join("")}</svg></section>`;
}

export function renderSvgMotionHtml(
  payload: SvgMotionPayload,
  accentColor?: string,
): string {
  const palette = resolveSvgMotionPalette(accentColor);
  if (payload.kind === "expand") {
    return renderClickExpandHtml(payload, palette);
  }
  if (payload.kind === "switch") {
    return renderClickSwitchHtml(payload, palette);
  }
  if (payload.kind === "quiz") {
    return renderClickQuizHtml(payload, palette);
  }
  return renderClickFlipHtml(payload, palette);
}
