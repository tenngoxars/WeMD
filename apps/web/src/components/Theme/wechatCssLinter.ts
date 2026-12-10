/**
 * 微信端 CSS 静态兼容性检查器
 * 依据 .agentdocs/product/wechat-render-constraints.md 及公众号粘贴实测规则
 */

export interface WechatCssIssue {
  id: string;
  severity: "warning" | "info";
  line: number;
  message: string;
  suggestion: string;
}

interface LintRule {
  id: string;
  severity: "warning" | "info";
  pattern: RegExp;
  message: string;
  suggestion: string;
}

const RULES: LintRule[] = [
  {
    id: "position",
    severity: "warning",
    pattern: /(?:^|[;{\s])position\s*:\s*(?:absolute|fixed|relative|sticky)\b/i,
    message: "微信编辑器会删除 position 属性，定位效果粘贴后将失效",
    suggestion: "改用 padding、margin、flex 或 background 渐变实现装饰与布局",
  },
  {
    id: "at-import",
    severity: "warning",
    pattern: /@import\b/i,
    message: "微信不支持外部 @import 样式表",
    suggestion: "请直接将所需 CSS 规则写入主题内",
  },
  {
    id: "font-face",
    severity: "warning",
    pattern: /@font-face\b/i,
    message: "微信会过滤自定义 @font-face 网络字体",
    suggestion: "请使用系统内置字体栈（如 PingFang SC、Songti SC、Georgia）",
  },
  {
    id: "keyframes-animation",
    severity: "warning",
    pattern: /@keyframes\b|(?:^|[;{\s])animation(?:-name)?\s*:/i,
    message: "微信不支持 CSS 动画（@keyframes / animation）",
    suggestion: "如需动效请使用编辑器工具栏的「SVG 互动动效」功能",
  },
  {
    id: "backdrop-filter",
    severity: "info",
    pattern: /(?:^|[;{\s])backdrop-filter\s*:/i,
    message: "backdrop-filter 毛玻璃效果在多数微信端会被忽略",
    suggestion: "建议改用半透明背景色作为降级方案",
  },
  {
    id: "non-wemd-id-selector",
    severity: "warning",
    pattern: /#(?!wemd(?![\w-]))[a-zA-Z_][\w-]*(?=\s*[{,.:>+~[\s]|$)/,
    message: "微信会清除正文 HTML 的 id 属性，非 #wemd 的 ID 选择器无效",
    suggestion: "改用类选择器（如 #wemd .custom-class）或标签选择器",
  },
  {
    id: "marker-pseudo",
    severity: "info",
    pattern: /::marker\b/i,
    message: "部分旧版微信客户端不支持 ::marker 列表标号着色",
    suggestion: "可接受降级为默认列表圆点色，或仅作渐进增强",
  },
];

/**
 * 保留换行符替换块注释，确保行号精确对应源码
 */
function stripCommentsPreserveLines(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, (match) =>
    match.replace(/[^\n]/g, " "),
  );
}

/**
 * 提取本行中所有处于块外（braceDepth === 0）的选择器片段，并推进花括号深度
 */
function extractOuterSelectorSegments(
  lineText: string,
  initialDepth: number,
): { selectorText: string; nextDepth: number } {
  let depth = initialDepth;
  let quote: "'" | '"' | null = null;
  let escaped = false;
  let selectorText = "";

  for (let i = 0; i < lineText.length; i += 1) {
    const ch = lineText[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (quote) {
      if (ch === "\\") escaped = true;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
      continue;
    }
    if (ch === "{") {
      depth += 1;
      selectorText += " ";
      continue;
    }
    if (ch === "}") {
      depth = Math.max(0, depth - 1);
      selectorText += " ";
      continue;
    }
    if (depth === 0) {
      selectorText += ch;
    }
  }

  return { selectorText, nextDepth: depth };
}

/**
 * 扫描 CSS 文本并返回微信端兼容性提醒（每条规则去重合并，保留首次命中行号）
 */
export function lintWechatCss(css: string): WechatCssIssue[] {
  if (!css.trim()) return [];

  const cleaned = stripCommentsPreserveLines(css);
  const lines = cleaned.split("\n");
  const issues: WechatCssIssue[] = [];
  const seen = new Set<string>();
  let braceDepth = 0;

  for (let i = 0; i < lines.length; i += 1) {
    const lineText = lines[i];
    const { selectorText, nextDepth } = extractOuterSelectorSegments(
      lineText,
      braceDepth,
    );
    braceDepth = nextDepth;

    if (!lineText.trim()) continue;

    for (const rule of RULES) {
      if (seen.has(rule.id)) continue;

      const target =
        rule.id === "non-wemd-id-selector" ? selectorText : lineText;
      if (!target.trim()) continue;

      if (rule.pattern.test(target)) {
        seen.add(rule.id);
        issues.push({
          id: rule.id,
          severity: rule.severity,
          line: i + 1,
          message: rule.message,
          suggestion: rule.suggestion,
        });
      }
    }
  }

  return issues;
}
