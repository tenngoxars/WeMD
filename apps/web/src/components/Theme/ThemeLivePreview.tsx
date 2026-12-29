import { useEffect, useMemo, useRef, memo } from "react";
import katexCss from "katex/dist/katex.min.css?inline";
import {
  createMarkdownParser,
  processHtml,
  convertCssToWeChatDarkMode,
  withImageLayoutFallbackCss,
} from "@wemd/core";
import { justifyImageRowsForPreview } from "../../services/imageLayoutJustify";
import { useEditorStore } from "../../store/editorStore";
import type {
  DesignerSectionId,
  DesignerVariables,
  ElementsBlockId,
  HeadingLevel,
} from "./ThemeDesigner/types";
import {
  getMermaidConfig,
  getThemedMermaidDiagram,
} from "../../utils/mermaidConfig";
import { loadMermaid } from "../../services/loadMermaid";

// 主题预览用的示例 Markdown 内容（覆盖公式、任务列表、提示块、表格、代码、Mermaid 等）
const PREVIEW_MARKDOWN = `# 一级标题示例

这是一段**加粗文本**、*斜体文本*、++下划线文本++、~~删除线文本~~、==高亮文本==和 [链接示例](https://github.com/tenngoxars/WeMD)。
正文段落通常需要设置行高和间距，行内公式如 $E = mc^2$ 也能保持流畅排版。

---

## 二级标题

> 这是一个引用块示例，通常用于强调重要内容或摘录。

> [!TIP]
> 这是一个提示块示例。可在「组件 → 其他」切换「默认彩色」或「跟随主题色」。

| 平台 | 特点 | 适用程度 |
| :--- | :--- | :--- |
| 微信 | 封闭但流量大 | ⭐⭐⭐⭐⭐ |
| 博客 | 自由但流量小 | ⭐⭐⭐ |

### 三级标题

这里演示脚注的使用：[WeChat Markdown](https://github.com/tenngoxars/WeMD "WeMD 是一款专为公众号设计的编辑器") 可以极大提升排版效率。

- [x] 支持微信安全 CSS 预设与兼容提醒
- [ ] 支持手机宽度与微信深色实时预览

- 无序列表
  - 嵌套的无序列表 A
  - 嵌套的无序列表 B

1. 有序列表
   1. 嵌套的有序列表 A
   2. 嵌套的有序列表 B

$$
\\sum_{i=1}^{n} i = \\frac{n(n+1)}{2}
$$

#### 四级标题

这里有 \`行内代码\` 样式，也可以用来表示 \`npm install wemd\` 等指令。

\`\`\`js
// 代码块示例
function hello() {
  const a = 1;
  const b = 2;
  console.log("Hello, Markdown!");
}
\`\`\`

\`\`\`mermaid
flowchart TD
  Start([Start]) --> Check{Is valid?}
  Check -- Yes --> Process[Process]
  Check -- No --> Reject[Reject]
  Process --> End([End])
  Reject --> End
\`\`\`

![WeMD 示例图片：不仅支持常规排版，更可以深度定制每一个细节。](https://img.wemd.app/example.jpg)
`;

export type PreviewViewportMode = "mobile" | "desktop";
export type PreviewColorScheme = "light" | "dark";

interface ThemeLivePreviewProps {
  /** 要预览的 CSS 样式代码 */
  css: string;
  designerVariables?: DesignerVariables;
  /** 是否使用当前文章内容，true=订阅 store 获取当前文章，false=使用内置示例 */
  useCurrentArticle?: boolean;
  /** 预览宽度模式 */
  viewportMode?: PreviewViewportMode;
  /** 预览色彩模式（浅色 / 微信深色） */
  colorScheme?: PreviewColorScheme;
  /** 可视化模式下点击预览元素回调，用于定位对应分区与样式块 */
  onInspectElement?: (
    section: DesignerSectionId,
    blockId?: ElementsBlockId,
    headingLevel?: HeadingLevel,
  ) => void;
}

function resolveInspectTarget(target: HTMLElement): {
  section: DesignerSectionId;
  blockId?: ElementsBlockId;
  headingLevel?: HeadingLevel;
} | null {
  // .mermaid (<pre class="mermaid">) 与 .footnotes-sep (<h3 class="footnotes-sep">) 必须优先于通用 pre/h3 判断
  if (
    target.closest(
      ".callout, .footnote-item, .footnotes-sep, .footnote-word, .footnote-ref, .mermaid",
    )
  ) {
    return { section: "components", blockId: "other" };
  }

  const heading = target.closest("h1, h2, h3, h4");
  if (heading) {
    return {
      section: "typography",
      blockId: "heading",
      headingLevel: heading.tagName.toLowerCase() as HeadingLevel,
    };
  }

  if (target.closest("blockquote")) {
    return { section: "typography", blockId: "quote" };
  }

  if (target.closest("pre, code")) {
    return { section: "components", blockId: "code" };
  }

  if (target.closest("figure, img, figcaption")) {
    return { section: "components", blockId: "image" };
  }

  if (target.closest("table")) {
    return { section: "components", blockId: "table" };
  }

  if (target.closest("ul, ol, li")) {
    return { section: "components", blockId: "list" };
  }

  if (target.closest("hr")) {
    return { section: "components", blockId: "hr" };
  }

  if (target.closest("strong, a, em, del, u, mark")) {
    return { section: "appearance", blockId: "inline" };
  }

  if (target.closest("p")) {
    return { section: "appearance", blockId: "paragraph" };
  }

  return null;
}

// 主题实时预览组件（使用 iframe 隔离样式，非内联注入极速刷新）
export const ThemeLivePreview = memo(function ThemeLivePreview({
  css,
  designerVariables,
  useCurrentArticle = false,
  viewportMode = "desktop",
  colorScheme = "light",
  onInspectElement,
}: ThemeLivePreviewProps) {
  const currentMarkdown = useEditorStore((state) =>
    useCurrentArticle ? state.markdown : "",
  );
  const showMacBar = designerVariables?.showMacBar ?? false;
  const parser = useMemo(
    () => createMarkdownParser({ showMacBar, mathRenderer: "katex" }),
    [showMacBar],
  );
  const isDarkMode = colorScheme === "dark";
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const mermaidRenderIdRef = useRef(0);
  const lastHtmlRef = useRef<string>("");
  const onInspectRef = useRef(onInspectElement);
  const previewFlashTimerRef = useRef<number | null>(null);
  const previewFlashElRef = useRef<HTMLElement | null>(null);
  const justifyCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      justifyCleanupRef.current?.();
      justifyCleanupRef.current = null;
    };
  }, []);

  useEffect(() => {
    onInspectRef.current = onInspectElement;
  }, [onInspectElement]);

  const mermaidTheme = designerVariables?.mermaidTheme || "base";
  const mermaidFontFamily = designerVariables?.fontFamily;
  const mermaidPrimaryColor = designerVariables?.primaryColor;
  const mermaidParagraphColor = designerVariables?.paragraphColor;
  const mermaidConfigKey = `${mermaidTheme}|${mermaidFontFamily || ""}|${mermaidPrimaryColor || ""}|${mermaidParagraphColor || ""}`;
  const lastMermaidKeyRef = useRef<string>("");
  const inspectable = Boolean(onInspectElement);

  const shellDoc = useMemo(
    () => `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="UTF-8">
      <style id="base-style">
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body {
          font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
          padding: 12px 10px 28px;
          font-size: 14px;
          line-height: 1.6;
          transition: background 0.15s, color 0.15s;
        }
        body:empty { display: none; }
        body.inspectable #wemd h1,
        body.inspectable #wemd h2,
        body.inspectable #wemd h3,
        body.inspectable #wemd h4,
        body.inspectable #wemd p,
        body.inspectable #wemd blockquote,
        body.inspectable #wemd .callout,
        body.inspectable #wemd pre,
        body.inspectable #wemd ul,
        body.inspectable #wemd ol,
        body.inspectable #wemd table,
        body.inspectable #wemd hr,
        body.inspectable #wemd figure {
          cursor: pointer;
          transition: outline-color 0.15s;
        }
        body.inspectable #wemd .wemd-inspect-flash {
          outline: 2px solid #07c160 !important;
          outline-offset: 2px;
          border-radius: 4px;
        }
      </style>
      <style id="katex-style">${katexCss}</style>
      <style id="theme-style"></style>
    </head>
    <body><div id="preview-root"></div></body>
    </html>
  `,
    [],
  );

  const finalCss = useMemo(() => {
    const withBase = withImageLayoutFallbackCss(css);
    return isDarkMode ? convertCssToWeChatDarkMode(withBase) : withBase;
  }, [css, isDarkMode]);
  // 当前文章为空（例如刚启动尚未加载或空白文档）时自动回退到内置示例，避免预览区白板
  const previewContent =
    useCurrentArticle && currentMarkdown && currentMarkdown.trim().length > 0
      ? currentMarkdown
      : PREVIEW_MARKDOWN;

  // 预览模式传非空占位 CSS（inlineStyles=false），避免每次滑块拖动重跑 Markdown/KaTeX/Highlight 解析，
  // 同时确保空白自定义 CSS 也能被包裹在 #wemd 容器内
  const html = useMemo(() => {
    const rawHtml = parser.render(previewContent);
    return processHtml(rawHtml, " ", false);
  }, [parser, previewContent]);

  useEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe) return;

    const renderMermaid = async (doc: Document) => {
      const blocks = Array.from(
        doc.querySelectorAll<HTMLElement>("pre.mermaid"),
      );
      if (blocks.length === 0) return;

      const renderToken = ++mermaidRenderIdRef.current;
      let mermaid: Awaited<ReturnType<typeof loadMermaid>>;
      try {
        mermaid = await loadMermaid();
      } catch (e) {
        console.error("Mermaid initialization failed in preview:", e);
        return;
      }
      if (mermaidRenderIdRef.current !== renderToken) return;

      const initConfig = getMermaidConfig(
        designerVariables
          ? {
              ...designerVariables,
              mermaidTheme,
              fontFamily: mermaidFontFamily || designerVariables.fontFamily,
              primaryColor:
                mermaidPrimaryColor || designerVariables.primaryColor,
              paragraphColor:
                mermaidParagraphColor || designerVariables.paragraphColor,
            }
          : undefined,
      );

      for (const [index, block] of blocks.entries()) {
        if (!block.dataset.mermaidRaw) {
          block.dataset.mermaidRaw = block.textContent ?? "";
        }
        const diagram = block.dataset.mermaidRaw ?? "";
        if (!diagram.trim()) continue;

        const themedDiagram = getThemedMermaidDiagram(diagram, initConfig);
        try {
          const { svg } = await mermaid.render(
            `theme-preview-${renderToken}-${index}`,
            themedDiagram,
          );
          if (mermaidRenderIdRef.current !== renderToken) return;
          block.innerHTML = svg;
        } catch (e) {
          console.error("Mermaid render error:", e);
        }
      }
    };

    const bindInspectClick = (doc: Document) => {
      if (doc.body.dataset.inspectBound === "true") return;
      doc.body.dataset.inspectBound = "true";
      doc.body.addEventListener("click", (event) => {
        const target = event.target as HTMLElement | null;
        if (!target) return;

        // 任何模式下都阻止预览 iframe 内链接导航，防止跨域页面替换导致预览白屏
        if (target.closest("a")) {
          event.preventDefault();
        }

        if (!onInspectRef.current) return;
        const hit = resolveInspectTarget(target);
        if (!hit) return;

        const highlightEl = target.closest<HTMLElement>(
          "h1, h2, h3, h4, blockquote, .callout, pre, figure, table, hr, ul, ol, p",
        );
        if (highlightEl) {
          if (previewFlashTimerRef.current !== null) {
            window.clearTimeout(previewFlashTimerRef.current);
          }
          previewFlashElRef.current?.classList.remove("wemd-inspect-flash");
          highlightEl.classList.remove("wemd-inspect-flash");
          void highlightEl.offsetWidth;
          highlightEl.classList.add("wemd-inspect-flash");
          previewFlashElRef.current = highlightEl;
          previewFlashTimerRef.current = window.setTimeout(() => {
            highlightEl.classList.remove("wemd-inspect-flash");
            previewFlashTimerRef.current = null;
          }, 700);
        }

        onInspectRef.current(hit.section, hit.blockId, hit.headingLevel);
      });
    };

    const updateContent = () => {
      const doc = iframe.contentDocument || iframe.contentWindow?.document;
      if (!doc) return;

      const themeStyle = doc.getElementById("theme-style");
      const root = doc.getElementById("preview-root");

      if (themeStyle && root) {
        const scrollY = iframe.contentWindow?.scrollY || 0;

        doc.body.style.background = isDarkMode ? "#191919" : "#fff";
        doc.body.style.color = isDarkMode ? "#d4d4d4" : "#000";
        doc.body.classList.toggle("inspectable", inspectable);
        bindInspectClick(doc);

        themeStyle.textContent = finalCss;
        const htmlChanged = lastHtmlRef.current !== html;
        if (htmlChanged) {
          justifyCleanupRef.current?.();
          root.innerHTML = html;
          lastHtmlRef.current = html;
          justifyCleanupRef.current = justifyImageRowsForPreview(root);
        } else if (!justifyCleanupRef.current) {
          // StrictMode 模拟卸载后重挂载时 html 未变，需重新绑定异步图片的等高监听
          justifyCleanupRef.current = justifyImageRowsForPreview(root);
        }

        iframe.contentWindow?.scrollTo(0, scrollY);
        if (htmlChanged || lastMermaidKeyRef.current !== mermaidConfigKey) {
          lastMermaidKeyRef.current = mermaidConfigKey;
          void renderMermaid(doc);
        }
      }
    };

    const doc = iframe.contentDocument || iframe.contentWindow?.document;
    if (
      doc &&
      doc.readyState === "complete" &&
      doc.getElementById("preview-root")
    ) {
      updateContent();
    } else {
      iframe.onload = updateContent;
    }

    return () => {
      if (iframe.onload === updateContent) {
        iframe.onload = null;
      }
      if (previewFlashTimerRef.current !== null) {
        window.clearTimeout(previewFlashTimerRef.current);
        previewFlashTimerRef.current = null;
      }
      previewFlashElRef.current?.classList.remove("wemd-inspect-flash");
      mermaidRenderIdRef.current += 1;
    };
    // 仅在 HTML、最终 CSS、明暗或 Mermaid 消费的 4 个字段变化时刷新，避免无关变量高频重绘 Mermaid
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [html, finalCss, isDarkMode, mermaidConfigKey, inspectable]);

  return (
    <div
      className={`theme-live-preview viewport-${viewportMode}`}
      data-viewport={viewportMode}
      data-color-scheme={colorScheme}
    >
      <div className="preview-stage">
        <div
          className={`preview-device-frame ${viewportMode === "mobile" ? "mobile" : "desktop"}`}
        >
          <iframe
            ref={iframeRef}
            className="preview-iframe"
            srcDoc={shellDoc}
            title="主题预览"
            sandbox="allow-same-origin"
          />
        </div>
      </div>
    </div>
  );
});
