interface HeadingPresetCss {
  content: string;
  extra?: string;
}

interface QuotePresetCss {
  base: string;
  extra?: string;
}

// 所有预设严格避免使用微信会剥离的 position 属性
const headingPresetTemplates: Record<
  string,
  (tag: string) => HeadingPresetCss
> = {
  simple: () => ({ content: "" }),
  "left-border": () => ({
    content: `
      display: inline-block;
      border-left: 4px solid var(--wemd-primary-color);
      padding-left: 10px;
    `,
  }),
  "bottom-border": () => ({
    content: `
      display: block;
      border-bottom: 2px solid var(--wemd-primary-color);
      padding-bottom: 8px;
    `,
  }),
  "underline-accent": () => ({
    content: `
      display: inline-block;
      padding-bottom: 6px;
      border-bottom: 3px solid var(--wemd-primary-color);
    `,
  }),
  "double-line": () => ({
    content: `
      display: inline-block;
      border-top: 2px solid var(--wemd-primary-color);
      border-bottom: 2px solid var(--wemd-primary-color);
      padding: 6px 8px;
    `,
  }),
  boxed: () => ({
    content: `
      display: block;
      background: var(--wemd-primary-color-20);
      border-left: 4px solid var(--wemd-primary-color);
      padding: 8px 12px;
      border-radius: 4px;
    `,
  }),
  "badge-bar": () => ({
    content: `
      display: block;
      background: linear-gradient(90deg, var(--wemd-primary-color-20) 0%, transparent 100%);
      border-left: 4px solid var(--wemd-primary-color);
      padding: 6px 12px;
      border-radius: 0 6px 6px 0;
    `,
  }),
  "bottom-highlight": () => ({
    content: `
      display: inline-block;
      background: linear-gradient(to bottom, transparent 60%, var(--wemd-primary-color-30) 60%);
      padding: 0 4px;
    `,
  }),
  pill: () => ({
    content: `
      background: var(--wemd-primary-color);
      color: #fff;
      padding: 4px 16px;
      border-radius: 20px;
      display: inline-block;
    `,
  }),
  bracket: (tag) => ({
    content: `
      display: inline-block;
      padding: 0 8px;
    `,
    extra: `
#wemd ${tag} .content::before {
  content: "[";
  margin-right: 5px;
  color: var(--wemd-primary-color);
  font-weight: bold;
}
#wemd ${tag} .content::after {
  content: "]";
  margin-left: 5px;
  color: var(--wemd-primary-color);
  font-weight: bold;
}
    `,
  }),
};

const quotePresetTemplates: Record<string, () => QuotePresetCss> = {
  "left-border": () => ({
    base: `
      background: var(--wemd-quote-background);
      border-left-style: var(--wemd-quote-border-style);
      border-left-width: var(--wemd-quote-border-width);
      border-left-color: var(--wemd-quote-border-color);
    `,
  }),
  "top-bottom-border": () => ({
    base: `
      border-top: var(--wemd-quote-border-width) var(--wemd-quote-border-style) var(--wemd-quote-border-color);
      border-bottom: var(--wemd-quote-border-width) var(--wemd-quote-border-style) var(--wemd-quote-border-color);
      border-left: none;
      background: var(--wemd-quote-background);
      text-align: center;
    `,
    extra: `
#wemd blockquote p { text-align: center; }
    `,
  }),
  "quotation-marks": () => ({
    base: `
      background: var(--wemd-quote-background);
      border-left: none;
      border-radius: 6px;
      padding-left: calc(var(--wemd-quote-padding-x) + 36px);
    `,
    extra: `
#wemd blockquote::before {
  content: "“";
  display: block;
  height: 0;
  font-size: 56px;
  color: var(--wemd-quote-border-color);
  font-family: Georgia, serif;
  line-height: 1;
  margin-left: -34px;
  margin-top: -6px;
  opacity: 0.35;
}
    `,
  }),
  boxed: () => ({
    base: `
      border: var(--wemd-quote-border-width) var(--wemd-quote-border-style) var(--wemd-quote-border-color);
      background: var(--wemd-quote-background);
      border-radius: 8px;
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.03);
    `,
  }),
  "card-soft": () => ({
    base: `
      background: var(--wemd-quote-background);
      border: 1px solid #e5e7eb;
      border-top: var(--wemd-quote-border-width) var(--wemd-quote-border-style) var(--wemd-quote-border-color);
      border-radius: 8px;
      box-shadow: 0 4px 12px rgba(15, 23, 42, 0.04);
    `,
  }),
  "center-accent": () => ({
    base: `
      background: transparent;
      border-left: none;
      text-align: center;
    `,
    extra: `
#wemd blockquote p { text-align: center; }
#wemd blockquote::before {
  content: "";
  display: block;
  width: 40px;
  height: var(--wemd-quote-border-width);
  background: var(--wemd-quote-border-color);
  margin: 0 auto 14px;
  opacity: 0.85;
}
#wemd blockquote::after {
  content: "";
  display: block;
  width: 40px;
  height: var(--wemd-quote-border-width);
  background: var(--wemd-quote-border-color);
  margin: 14px auto 0;
  opacity: 0.85;
}
    `,
  }),
  // 微信会删除 position: absolute，改用四组线性渐变绘制左上与右下直角框，零 position 依赖
  "corner-frame": () => ({
    base: `
      background-color: var(--wemd-quote-background);
      border-left: none;
      background-image:
        linear-gradient(var(--wemd-quote-border-color), var(--wemd-quote-border-color)),
        linear-gradient(var(--wemd-quote-border-color), var(--wemd-quote-border-color)),
        linear-gradient(var(--wemd-quote-border-color), var(--wemd-quote-border-color)),
        linear-gradient(var(--wemd-quote-border-color), var(--wemd-quote-border-color));
      background-repeat: no-repeat;
      background-size:
        20px var(--wemd-quote-border-width),
        var(--wemd-quote-border-width) 20px,
        20px var(--wemd-quote-border-width),
        var(--wemd-quote-border-width) 20px;
      background-position: top left, top left, bottom right, bottom right;
    `,
  }),
};

/**
 * 获取标题预设 CSS 模板
 */
export function getHeadingPresetCSS(
  presetId: string,
  _color: string,
  tag: string,
): { content: string; extra: string } {
  const template =
    headingPresetTemplates[presetId] || headingPresetTemplates.simple;
  const css = template(tag);
  return { content: css.content || "", extra: css.extra || "" };
}

/**
 * 获取引用预设 CSS
 */
export function getQuotePresetCSS(
  presetId: string,
  _color: string,
  _bgColor: string,
  _textColor: string,
  _borderWidth: number,
  _borderStyle: string,
  _padding: number,
  _centered?: boolean,
): { base: string; extra: string } {
  const template =
    quotePresetTemplates[presetId] || quotePresetTemplates["left-border"];
  const css = template();
  return { base: css.base || "", extra: css.extra || "" };
}
