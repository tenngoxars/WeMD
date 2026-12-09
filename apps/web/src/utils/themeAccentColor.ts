import type { DesignerVariables } from "../components/Theme/ThemeDesigner/types";

const DEFAULT_SVG_ACCENT = "#07C160";
const COLOR_VALUE_RE = /#(?:[0-9a-f]{6}|[0-9a-f]{3})\b|rgba?\([^)]+\)/i;
const COLOR_PROP_RE =
  /(?:border-left-color|border-left|border-bottom-color|border-bottom|border-color|background-color|color)\s*:\s*([^;}\n]+)/gi;

const isNearWhite = (color: string): boolean => {
  const c = color.trim().toLowerCase();
  return (
    c === "#fff" ||
    c === "#ffffff" ||
    c === "#fafafa" ||
    c === "#f5f5f5" ||
    c === "#eee" ||
    c === "#eeeeee"
  );
};

const isNeutralColor = (color: string): boolean => {
  const c = color.trim().toLowerCase();
  if (
    c === "#000" ||
    c === "#000000" ||
    c === "#fff" ||
    c === "#ffffff" ||
    c === "#333" ||
    c === "#333333" ||
    c === "#222" ||
    c === "#222222" ||
    c === "#1a1a1a" ||
    c === "#2b2b2b" ||
    c === "#666" ||
    c === "#666666" ||
    c === "#888" ||
    c === "#888888" ||
    c === "#999" ||
    c === "#999999" ||
    c === "#ddd" ||
    c === "#dddddd" ||
    c === "#eee" ||
    c === "#eeeeee" ||
    c === "#f5f5f5" ||
    c === "#fafafa"
  ) {
    return true;
  }
  return false;
};

/**
 * 按 CSS 层叠规则只取同一选择器的最后一个声明块（避免命中前置 basicTheme 的默认值），
 * 再从该块内依次提取非中性强调色。
 */
const extractColorFromLastRule = (
  css: string,
  selectorRe: RegExp,
): string | null => {
  let lastBlock: string | null = null;
  for (const match of css.matchAll(selectorRe)) {
    lastBlock = match[1];
  }
  if (!lastBlock) return null;

  for (const propMatch of lastBlock.matchAll(COLOR_PROP_RE)) {
    const valueMatch = COLOR_VALUE_RE.exec(propMatch[1]);
    if (valueMatch && !isNeutralColor(valueMatch[0])) {
      return valueMatch[0];
    }
  }
  return null;
};

/**
 * 从设计器变量或主题 CSS 中提取显式主题强调色；未声明时返回 undefined。
 */
export function extractThemeAccentColor(
  css?: string,
  designerVariables?: DesignerVariables,
): string | undefined {
  const fromDesigner = designerVariables?.primaryColor?.trim();
  const designerMatch = fromDesigner
    ? COLOR_VALUE_RE.exec(fromDesigner)?.[0]
    : undefined;
  if (designerMatch && !isNearWhite(designerMatch)) {
    return designerMatch;
  }

  if (css) {
    let lastVarColor: string | null = null;
    for (const varMatch of css.matchAll(
      /--wemd-primary(?:-color)?\s*:\s*([^;}\n]+)/gi,
    )) {
      const value = COLOR_VALUE_RE.exec(varMatch[1])?.[0];
      if (value && !isNearWhite(value)) {
        lastVarColor = value;
      }
    }
    if (lastVarColor) return lastVarColor;

    const candidates = [
      /#wemd\s+a\s*\{([^}]+)\}/gi,
      /#wemd\s+blockquote(?:\.multiquote-1)?\s*\{([^}]+)\}/gi,
      /#wemd\s+strong\s*\{([^}]+)\}/gi,
      /#wemd\s+h2\s*\{([^}]+)\}/gi,
    ];
    for (const re of candidates) {
      const found = extractColorFromLastRule(css, re);
      if (found) return found;
    }
  }

  return undefined;
}

/**
 * 提取当前文章主题强调色（兜底默认微信绿），供 SVG 互动动效卡片与主题自动联动。
 */
export function resolveThemeAccentColor(
  css?: string,
  designerVariables?: DesignerVariables,
): string {
  return extractThemeAccentColor(css, designerVariables) ?? DEFAULT_SVG_ACCENT;
}
