// 高合理性语义排版模型与 DesignerVariables 双向映射（100% 兼容老主题字段）
import type { DesignerVariables } from "./types";
import { normalizeDesignerVariables } from "./defaults";

export type ReadingDensity = "compact" | "comfortable" | "spacious";
export type QuoteSurface = "none" | "neutral" | "tinted";
export type InlineCodePreset = "rose" | "primary" | "github";
export type H3StyleMode = "simple" | "left-border" | "accent-text";

export const CODE_THEME_BACKGROUNDS: Record<string, string> = {
  github: "#f8f8f8",
  vscode: "#1e1e1e",
  "night-owl": "#011627",
  dracula: "#282a36",
  "solarized-light": "#fdf6e3",
  "atom-one-light": "#fafafa",
  monokai: "#272822",
  "solarized-dark": "#002b36",
  xcode: "#f8f8f8",
};

const HEX_6_RE = /^#[0-9a-fA-F]{6}$/;

/**
 * 将 3/6 位 Hex 与指定不透明度（0~1）合成为白色基底上的实色浅 Tint（兼容微信全端）
 */
export function tintHexOnWhite(hex: string, ratio: number): string {
  const trimmed = hex.trim();
  let normalized = trimmed;
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    const h = trimmed.slice(1);
    normalized = `#${h[0]}${h[0]}${h[1]}${h[1]}${h[2]}${h[2]}`;
  }
  if (!HEX_6_RE.test(normalized)) return "#f5f5f5";

  const r = parseInt(normalized.slice(1, 3), 16);
  const g = parseInt(normalized.slice(3, 5), 16);
  const b = parseInt(normalized.slice(5, 7), 16);

  const mix = (channel: number) =>
    Math.round(255 * (1 - ratio) + channel * ratio)
      .toString(16)
      .padStart(2, "0");

  return `#${mix(r)}${mix(g)}${mix(b)}`.toUpperCase();
}

const sameColor = (a?: string, b?: string) =>
  Boolean(a && b && a.trim().toLowerCase() === b.trim().toLowerCase());

/**
 * 切换品牌主色：自动派生整套协调色板（边框、浅底、链接、脚注、列表、已跟随主色的表头/标题）
 */
export function applyBrandColor(
  prev: DesignerVariables,
  newColor: string,
): DesignerVariables {
  const oldPrimary = prev.primaryColor;
  const oldTint = tintHexOnWhite(oldPrimary, 0.08);
  const oldSoftBorder = tintHexOnWhite(oldPrimary, 0.28);
  const newTint = tintHexOnWhite(newColor, 0.08);
  const newSoftBorder = tintHexOnWhite(newColor, 0.28);

  const quoteWasTinted = sameColor(prev.quoteBackground, oldTint);
  const tableWasTinted =
    sameColor(prev.tableHeaderBackground, oldTint) ||
    sameColor(prev.tableHeaderBackground, `${oldPrimary}15`);

  const followHeadingColor = (color: string) =>
    sameColor(color, oldPrimary) ? newColor : color;

  return {
    ...prev,
    primaryColor: newColor,
    quoteBorderColor: newColor,
    quoteBackground: quoteWasTinted ? newTint : prev.quoteBackground,
    linkColor: newColor,
    footnoteHeaderColor: newColor,
    listMarkerColor: newColor,
    listMarkerColorL2: newColor,
    inlineCodeColor:
      prev.inlineCodeStyle === "color-text" ||
      sameColor(prev.inlineCodeColor, oldPrimary)
        ? newColor
        : prev.inlineCodeColor,
    inlineCodeBackground: sameColor(prev.inlineCodeBackground, oldTint)
      ? newTint
      : prev.inlineCodeBackground,
    tableHeaderBackground: tableWasTinted
      ? newTint
      : prev.tableHeaderBackground,
    tableHeaderColor: sameColor(prev.tableHeaderColor, oldPrimary)
      ? newColor
      : prev.tableHeaderColor,
    tableBorderColor: sameColor(prev.tableBorderColor, oldSoftBorder)
      ? newSoftBorder
      : prev.tableBorderColor,
    hrColor:
      prev.hrStyle === "pill" &&
      sameColor(prev.hrColor, tintHexOnWhite(oldPrimary, 0.45))
        ? tintHexOnWhite(newColor, 0.45)
        : prev.hrColor,
    h1: { ...prev.h1, color: followHeadingColor(prev.h1.color) },
    h2: { ...prev.h2, color: followHeadingColor(prev.h2.color) },
    h3: { ...prev.h3, color: followHeadingColor(prev.h3.color) },
    h4: { ...prev.h4, color: followHeadingColor(prev.h4.color) },
  };
}

/**
 * 切换正文字号（15 / 16 / 17px），按清晰视觉层级同步缩放 H1~H4 字号阶梯
 */
export function applyFontSizeScale(
  prev: DesignerVariables,
  fontSize: "15px" | "16px" | "17px",
): DesignerVariables {
  const scales: Record<
    "15px" | "16px" | "17px",
    { h1: number; h2: number; h3: number; h4: number; quote: number }
  > = {
    "15px": { h1: 22, h2: 18, h3: 16, h4: 15, quote: 14 },
    "16px": { h1: 24, h2: 20, h3: 17, h4: 16, quote: 15 },
    "17px": { h1: 26, h2: 21, h3: 18, h4: 17, quote: 16 },
  };
  const s = scales[fontSize];
  return {
    ...prev,
    fontSize,
    quoteFontSize: s.quote,
    h1: { ...prev.h1, fontSize: s.h1 },
    h2: { ...prev.h2, fontSize: s.h2 },
    h3: { ...prev.h3, fontSize: s.h3 },
    h4: { ...prev.h4, fontSize: s.h4 },
  };
}

/**
 * 切换阅读呼吸感：联动行高、段间距、标题上下留白与块间距，保持出版级垂直韵律
 */
export function applyReadingDensity(
  prev: DesignerVariables,
  density: ReadingDensity,
): DesignerVariables {
  const presets: Record<
    ReadingDensity,
    {
      lineHeight: string;
      paragraphMargin: number;
      listSpacing: number;
      quotePaddingY: number;
      quoteLineHeight: number;
      imageMargin: number;
      hrMargin: number;
      h1Top: number;
      h1Bottom: number;
      h2Top: number;
      h2Bottom: number;
      h3Top: number;
      h3Bottom: number;
      h4Top: number;
      h4Bottom: number;
    }
  > = {
    compact: {
      lineHeight: "1.6",
      paragraphMargin: 12,
      listSpacing: 4,
      quotePaddingY: 10,
      quoteLineHeight: 1.55,
      imageMargin: 16,
      hrMargin: 18,
      h1Top: 26,
      h1Bottom: 16,
      h2Top: 22,
      h2Bottom: 12,
      h3Top: 18,
      h3Bottom: 8,
      h4Top: 14,
      h4Bottom: 6,
    },
    comfortable: {
      lineHeight: "1.75",
      paragraphMargin: 16,
      listSpacing: 6,
      quotePaddingY: 14,
      quoteLineHeight: 1.7,
      imageMargin: 22,
      hrMargin: 24,
      h1Top: 34,
      h1Bottom: 20,
      h2Top: 28,
      h2Bottom: 16,
      h3Top: 22,
      h3Bottom: 12,
      h4Top: 18,
      h4Bottom: 8,
    },
    spacious: {
      lineHeight: "1.9",
      paragraphMargin: 22,
      listSpacing: 8,
      quotePaddingY: 16,
      quoteLineHeight: 1.8,
      imageMargin: 28,
      hrMargin: 32,
      h1Top: 42,
      h1Bottom: 26,
      h2Top: 36,
      h2Bottom: 20,
      h3Top: 28,
      h3Bottom: 14,
      h4Top: 22,
      h4Bottom: 10,
    },
  };

  const p = presets[density];
  return {
    ...prev,
    lineHeight: p.lineHeight,
    paragraphMargin: p.paragraphMargin,
    paragraphPadding: 0,
    listSpacing: p.listSpacing,
    quotePaddingY: p.quotePaddingY,
    quoteLineHeight: p.quoteLineHeight,
    imageMargin: p.imageMargin,
    hrMargin: p.hrMargin,
    h1: { ...prev.h1, marginTop: p.h1Top, marginBottom: p.h1Bottom },
    h2: { ...prev.h2, marginTop: p.h2Top, marginBottom: p.h2Bottom },
    h3: { ...prev.h3, marginTop: p.h3Top, marginBottom: p.h3Bottom },
    h4: { ...prev.h4, marginTop: p.h4Top, marginBottom: p.h4Bottom },
  };
}

export function inferReadingDensity(v: DesignerVariables): ReadingDensity {
  const lh = Number.parseFloat(v.lineHeight);
  if (Number.isFinite(lh)) {
    if (lh <= 1.62) return "compact";
    if (lh >= 1.85) return "spacious";
  }
  return "comfortable";
}

export function applyQuoteSurface(
  prev: DesignerVariables,
  surface: QuoteSurface,
): DesignerVariables {
  if (surface === "none") {
    return { ...prev, quoteBackground: "transparent" };
  }
  if (surface === "tinted") {
    return {
      ...prev,
      quoteBackground: tintHexOnWhite(prev.primaryColor, 0.08),
    };
  }
  return { ...prev, quoteBackground: "#f6f7f9" };
}

export function inferQuoteSurface(v: DesignerVariables): QuoteSurface {
  const bg = (v.quoteBackground || "").trim().toLowerCase();
  if (!bg || bg === "transparent") return "none";
  if (sameColor(bg, tintHexOnWhite(v.primaryColor, 0.08))) return "tinted";
  return "neutral";
}

export function applyH3StyleMode(
  prev: DesignerVariables,
  mode: H3StyleMode,
): DesignerVariables {
  if (mode === "left-border") {
    return {
      ...prev,
      h3: { ...prev.h3, preset: "left-border", color: "#222222" },
    };
  }
  if (mode === "accent-text") {
    return {
      ...prev,
      h3: { ...prev.h3, preset: "simple", color: prev.primaryColor },
    };
  }
  return {
    ...prev,
    h3: { ...prev.h3, preset: "simple", color: "#222222" },
  };
}

export function inferH3StyleMode(v: DesignerVariables): H3StyleMode {
  if (v.h3.preset && v.h3.preset !== "simple") return "left-border";
  if (sameColor(v.h3.color, v.primaryColor)) return "accent-text";
  return "simple";
}

export function applyInlineCodePreset(
  prev: DesignerVariables,
  preset: InlineCodePreset,
): DesignerVariables {
  if (preset === "primary") {
    return {
      ...prev,
      inlineCodeStyle: "rounded",
      inlineCodeColor: prev.primaryColor,
      inlineCodeBackground: tintHexOnWhite(prev.primaryColor, 0.08),
    };
  }
  if (preset === "github") {
    return {
      ...prev,
      inlineCodeStyle: "github",
      inlineCodeColor: "#24292e",
      inlineCodeBackground: "rgba(27,31,35,0.05)",
    };
  }
  return {
    ...prev,
    inlineCodeStyle: "simple",
    inlineCodeColor: "#c7254e",
    inlineCodeBackground: "#f9f2f4",
  };
}

export function inferInlineCodePreset(v: DesignerVariables): InlineCodePreset {
  if (v.inlineCodeStyle === "github") return "github";
  if (
    v.inlineCodeStyle === "color-text" ||
    sameColor(v.inlineCodeColor, v.primaryColor)
  ) {
    return "primary";
  }
  return "rose";
}

export function applyTableAccented(
  prev: DesignerVariables,
  accented: boolean,
): DesignerVariables {
  if (accented) {
    return {
      ...prev,
      tableHeaderBackground: tintHexOnWhite(prev.primaryColor, 0.08),
      tableHeaderColor: prev.primaryColor,
      tableBorderColor: tintHexOnWhite(prev.primaryColor, 0.28),
    };
  }
  return {
    ...prev,
    tableHeaderBackground: "#f8f8f8",
    tableHeaderColor: "inherit",
    tableBorderColor: "#dfe2e5",
  };
}

export function inferTableAccented(v: DesignerVariables): boolean {
  return (
    sameColor(v.tableHeaderColor, v.primaryColor) ||
    sameColor(v.tableHeaderBackground, tintHexOnWhite(v.primaryColor, 0.08))
  );
}

/**
 * 依据高层次设计决策对象一次性派生完整且协调的 DesignerVariables（供 AI 生成与初始化共用）
 */
export interface HighLevelThemeSpec {
  primaryColor?: string;
  pageBackground?: string;
  paragraphColor?: string;
  fontSize?: "15px" | "16px" | "17px";
  density?: ReadingDensity;
  textJustify?: boolean;
  textIndent?: boolean;
  h2Preset?: string;
  h2Centered?: boolean;
  h2AccentColor?: boolean;
  h3Mode?: H3StyleMode;
  h1Preset?: string;
  h1Centered?: boolean;
  strongStyle?: string;
  quotePreset?: string;
  quoteSurface?: QuoteSurface;
  calloutStyle?: "default" | "primary";
  codeTheme?: string;
  showMacBar?: boolean;
  inlineCodePreset?: InlineCodePreset;
  imageBorderRadius?: number;
  hrStyle?: "solid" | "dashed" | "dotted" | "double" | "pill";
  tableZebra?: boolean;
  tableAccented?: boolean;
  footnoteHeader?: string;
  customCss?: string;
}

export function buildVariablesFromSpec(
  spec: HighLevelThemeSpec,
  base?: DesignerVariables,
): DesignerVariables {
  let next = normalizeDesignerVariables(base);

  if (spec.primaryColor) {
    next = applyBrandColor(next, spec.primaryColor);
  }
  if (spec.pageBackground !== undefined) {
    next = {
      ...next,
      pageBackground: spec.pageBackground,
      // 带纸张底色时给合理呼吸边距，透明时保持默认 8px
      pagePadding: spec.pageBackground ? 14 : 8,
    };
  }
  if (spec.paragraphColor) {
    next = { ...next, paragraphColor: spec.paragraphColor };
  }
  if (spec.fontSize) {
    next = applyFontSizeScale(next, spec.fontSize);
  }
  if (spec.density) {
    next = applyReadingDensity(next, spec.density);
  }
  if (typeof spec.textJustify === "boolean") {
    next = { ...next, textJustify: spec.textJustify };
  }
  if (typeof spec.textIndent === "boolean") {
    next = { ...next, textIndent: spec.textIndent };
  }
  if (spec.h2Preset) {
    next = { ...next, h2: { ...next.h2, preset: spec.h2Preset } };
  }
  if (typeof spec.h2Centered === "boolean") {
    next = { ...next, h2: { ...next.h2, centered: spec.h2Centered } };
  }
  if (typeof spec.h2AccentColor === "boolean") {
    next = {
      ...next,
      h2: {
        ...next.h2,
        color: spec.h2AccentColor ? next.primaryColor : "#1f2937",
      },
    };
  }
  if (spec.h3Mode) {
    next = applyH3StyleMode(next, spec.h3Mode);
  }
  if (spec.h1Preset) {
    next = { ...next, h1: { ...next.h1, preset: spec.h1Preset } };
  }
  if (typeof spec.h1Centered === "boolean") {
    next = { ...next, h1: { ...next.h1, centered: spec.h1Centered } };
  }
  if (spec.strongStyle) {
    next = { ...next, strongStyle: spec.strongStyle, strongColor: "inherit" };
  }
  if (spec.quotePreset) {
    next = { ...next, quotePreset: spec.quotePreset };
  }
  if (spec.quoteSurface) {
    next = applyQuoteSurface(next, spec.quoteSurface);
  }
  if (spec.calloutStyle) {
    next = { ...next, calloutStyle: spec.calloutStyle };
  }
  if (spec.codeTheme) {
    next = {
      ...next,
      codeTheme: spec.codeTheme,
      codeBackground:
        CODE_THEME_BACKGROUNDS[spec.codeTheme] || next.codeBackground,
    };
  }
  if (typeof spec.showMacBar === "boolean") {
    next = { ...next, showMacBar: spec.showMacBar };
  }
  if (spec.inlineCodePreset) {
    next = applyInlineCodePreset(next, spec.inlineCodePreset);
  }
  if (typeof spec.imageBorderRadius === "number") {
    next = { ...next, imageBorderRadius: spec.imageBorderRadius };
  }
  if (spec.hrStyle) {
    next = {
      ...next,
      hrStyle: spec.hrStyle,
      hrHeight: spec.hrStyle === "pill" ? 3 : 1,
      hrColor:
        spec.hrStyle === "pill"
          ? tintHexOnWhite(next.primaryColor, 0.45)
          : "#e5e7eb",
    };
  }
  if (typeof spec.tableZebra === "boolean") {
    next = { ...next, tableZebra: spec.tableZebra };
  }
  if (typeof spec.tableAccented === "boolean") {
    next = applyTableAccented(next, spec.tableAccented);
  }
  if (spec.footnoteHeader !== undefined) {
    next = { ...next, footnoteHeader: spec.footnoteHeader };
  }
  if (spec.customCss !== undefined) {
    next = { ...next, customCss: spec.customCss };
  }

  return next;
}

export type BaseDirectionId = "modern" | "editorial" | "tech";

export interface BaseDirectionPreset {
  id: BaseDirectionId;
  label: string;
  desc: string;
  accent: string;
  paper: string;
  spec: HighLevelThemeSpec;
}

/**
 * 3 个视觉区别极大的基础方向（无需 AI，一键切换截然不同的气质骨架）
 */
export const BASE_DIRECTIONS: BaseDirectionPreset[] = [
  {
    id: "modern",
    label: "现代简约",
    desc: "简洁耐读 · 翡翠绿",
    accent: "#07C160",
    paper: "#FFFFFF",
    spec: {
      primaryColor: "#07C160",
      pageBackground: "",
      paragraphColor: "#27272A",
      fontSize: "16px",
      density: "comfortable",
      textJustify: true,
      textIndent: false,
      h1Preset: "simple",
      h1Centered: false,
      h2Preset: "left-border",
      h2Centered: false,
      h2AccentColor: false,
      h3Mode: "simple",
      strongStyle: "color",
      quotePreset: "left-border",
      quoteSurface: "neutral",
      calloutStyle: "default",
      codeTheme: "github",
      showMacBar: true,
      inlineCodePreset: "github",
      imageBorderRadius: 8,
      hrStyle: "solid",
      tableZebra: true,
      tableAccented: false,
      footnoteHeader: "参考资料",
    },
  },
  {
    id: "editorial",
    label: "刊物人文",
    desc: "居中标题 · 朱砂红",
    accent: "#B83B2A",
    paper: "#FFFFFF",
    spec: {
      primaryColor: "#B83B2A",
      pageBackground: "",
      paragraphColor: "#2C2925",
      fontSize: "16px",
      density: "spacious",
      textJustify: true,
      textIndent: false,
      h1Preset: "double-line",
      h1Centered: true,
      h2Preset: "double-line",
      h2Centered: true,
      h2AccentColor: false,
      h3Mode: "accent-text",
      strongStyle: "highlighter-bottom",
      quotePreset: "quotation-marks",
      quoteSurface: "tinted",
      calloutStyle: "primary",
      codeTheme: "solarized-light",
      showMacBar: false,
      inlineCodePreset: "rose",
      imageBorderRadius: 4,
      hrStyle: "pill",
      tableZebra: false,
      tableAccented: true,
      footnoteHeader: "延伸阅读",
    },
  },
  {
    id: "tech",
    label: "硬核技术",
    desc: "深色代码 · 科技蓝",
    accent: "#2563EB",
    paper: "#FFFFFF",
    spec: {
      primaryColor: "#2563EB",
      pageBackground: "",
      paragraphColor: "#1F2937",
      fontSize: "15px",
      density: "compact",
      textJustify: false,
      textIndent: false,
      h1Preset: "bottom-border",
      h1Centered: false,
      h2Preset: "badge-bar",
      h2Centered: false,
      h2AccentColor: true,
      h3Mode: "left-border",
      strongStyle: "color",
      quotePreset: "card-soft",
      quoteSurface: "neutral",
      calloutStyle: "default",
      codeTheme: "vscode",
      showMacBar: true,
      inlineCodePreset: "primary",
      imageBorderRadius: 8,
      hrStyle: "dashed",
      tableZebra: true,
      tableAccented: true,
      footnoteHeader: "参考链接",
    },
  },
];
