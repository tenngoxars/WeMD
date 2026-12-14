const IMAGEFLOW_BASE_MARK = "/* wemd-imageflow-base */";
const IMAGE_LAYOUT_BASE_MARK = "/* wemd-image-layout-base */";

export const imageFlowBaseCss = `${IMAGEFLOW_BASE_MARK}
#wemd .imageflow-layer1 {
  margin-top: 1em;
  margin-bottom: 0.5em;
  white-space: normal;
  border: 0px none;
  padding: 0px;
  overflow: hidden;
}

#wemd .imageflow-layer2 {
  white-space: nowrap;
  width: 100%;
  overflow-x: auto;
  -webkit-overflow-scrolling: touch;
  scroll-snap-type: x mandatory;
  padding-bottom: 4px;
}

#wemd .imageflow-layer3 {
  display: inline-block;
  word-wrap: break-word;
  white-space: normal;
  vertical-align: top;
  width: auto;
  margin-right: 10px;
  scroll-snap-align: start;
  border-radius: 8px;
  overflow: hidden;
  box-sizing: border-box;
}

#wemd .imageflow-layer3:last-child {
  margin-right: 0;
}

#wemd .imageflow-img {
  display: block;
  height: 172px;
  width: auto;
  max-width: none;
  margin: 0;
  padding: 0;
  border: 0;
  border-radius: 8px;
  background: transparent;
  box-shadow: none;
  box-sizing: border-box;
}

#wemd .imageflow-caption {
  text-align: center;
  text-indent: 0;
  margin: 6px 0 0;
  padding: 0;
  color: #888;
  font-size: 12px;
  line-height: 1.5;
}`;

export const imageLayoutBaseCss = `${IMAGE_LAYOUT_BASE_MARK}
/* 扩展图片排版（双图并排 / 三图网格 / 1大2小拼图） */
#wemd .image-layout-grid,
#wemd .image-layout-hero {
  margin: 1em 0;
  padding: 0;
  border: 0;
}

#wemd .image-layout-row {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  margin: 0 0 10px;
  padding: 0;
}

#wemd .image-layout-row:last-child {
  margin-bottom: 0;
}

#wemd .image-layout-cell {
  flex-shrink: 0;
  min-width: 0;
  margin: 0;
  padding: 0;
  box-sizing: border-box;
  overflow: hidden;
}

#wemd .image-layout-cell-2 {
  width: 48.5%;
}

#wemd .image-layout-cell-3 {
  width: 32%;
}

#wemd .image-layout-cell-empty {
  visibility: hidden;
}

#wemd .image-layout-hero-lead {
  width: 100%;
  margin: 0 0 10px;
  padding: 0;
  box-sizing: border-box;
}

#wemd .image-layout-hero-lead:last-child {
  margin-bottom: 0;
}

#wemd .image-layout-img {
  display: block;
  width: 100%;
  height: auto;
  margin: 0;
  padding: 0;
  border: 0;
  border-radius: 6px;
  background: transparent;
  box-shadow: none;
  box-sizing: border-box;
}

#wemd .image-layout-caption {
  margin: 6px 0 0;
  padding: 0;
  text-align: center;
  text-indent: 0;
  color: #7f8794;
  font-size: 12px;
  line-height: 1.5;
}`;

const LEADING_AT_RULES_RE =
  /^(?:\s|\/\*[\s\S]*?\*\/|@(?:charset|import)\s+(?:"[^"\\]*(?:\\.[^"\\]*)*"|'[^'\\]*(?:\\.[^'\\]*)*'|[^;])+;|@layer\s+[^{;]+;)*/i;

/**
 * 为自定义主题前置多图排版基础样式，避免历史/外部 CSS 主题缺少布局规则导致并排退化为竖排。
 * 前置拼接保证自定义主题自身写的覆写规则（或可视化设计器变量）仍按层叠顺序优先生效。
 */
export function withImageLayoutFallbackCss(css: string): string {
  const prefixes: string[] = [];
  const cssWithoutComments = css.replace(/\/\*[\s\S]*?\*\//g, "");

  // 仅在主题未自带有效横滑规则时补齐 imageflow，保留老主题对旧版横滑的自定义外观
  if (
    !css.includes(IMAGEFLOW_BASE_MARK) &&
    !/\.imageflow-layer2\b/.test(cssWithoutComments)
  ) {
    prefixes.push(imageFlowBaseCss);
  }

  // 始终为未含基础标记的主题前置 image-layout，确保用户只覆写部分样式（如图注色）时仍维持 flex 并排
  if (!css.includes(IMAGE_LAYOUT_BASE_MARK)) {
    prefixes.push(imageLayoutBaseCss);
  }

  if (prefixes.length === 0) {
    return css;
  }

  const fallback = prefixes.join("\n\n");
  if (!css) {
    return fallback;
  }

  // 保留顶部的 @charset / @import / 无块 @layer 声明，避免插入普通规则后被浏览器忽略
  const leadingMatch = css.match(LEADING_AT_RULES_RE);
  const insertAt = leadingMatch ? leadingMatch[0].length : 0;
  if (insertAt > 0) {
    const head = css.slice(0, insertAt).trimEnd();
    const tail = css.slice(insertAt).trimStart();
    return tail
      ? `${head}\n\n${fallback}\n\n${tail}`
      : `${head}\n\n${fallback}`;
  }
  return `${fallback}\n\n${css}`;
}
