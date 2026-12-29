import { memo, useEffect, useMemo, useRef } from "react";
import {
  convertCssToWeChatDarkMode,
  createMarkdownParser,
  processHtml,
  withImageLayoutFallbackCss,
} from "@wemd/core";
import { useThemeStore } from "../../../store/themeStore";
import { useEditorStore } from "../../../store/editorStore";
import { useFileStore } from "../../../store/fileStore";
import { useUITheme } from "../../../hooks/useUITheme";
import {
  expandSnippet,
  resolveArticleSnippetContext,
} from "../../../services/snippets/snippetExpand";
import { justifyImageRowsForPreview } from "../../../services/imageLayoutJustify";
import { resolveThemeAccentColor } from "../../../utils/themeAccentColor";

const STATIC_SHELL_DOC = `<!DOCTYPE html><html><head><meta charset="UTF-8" /><style id="base-style"></style><style id="theme-style"></style></head><body><div id="preview-root"></div></body></html>`;

const buildBaseCss = (isDark: boolean) => `
  * { box-sizing: border-box; }
  html, body {
    margin: 0; padding: 0; min-height: 100%;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    background: ${isDark ? "#191919" : "#ffffff"};
    color: ${isDark ? "#e5e5e5" : "#222222"};
  }
  body { padding: 18px 20px; }
  #preview-root { width: 100%; }
  img { max-width: 100%; height: auto; }
`;

/** 静态隔离 iframe 预览，动态更新样式与内容，避免切暗黑重载竞态空白 */
export const SnippetPreview = memo(function SnippetPreview({
  content,
}: {
  content: string;
}) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const themeId = useThemeStore((s) => s.themeId);
  const customCSS = useThemeStore((s) => s.customCSS);
  const getThemeCSS = useThemeStore((s) => s.getThemeCSS);
  const articleMarkdown = useEditorStore((s) => s.markdown);
  const currentFile = useFileStore((s) => s.currentFile);
  const isDark = useUITheme((s) => s.theme) === "dark";

  const lightCss = useMemo(
    () => withImageLayoutFallbackCss(customCSS || getThemeCSS(themeId, false)),
    [customCSS, getThemeCSS, themeId],
  );
  const themeCss = useMemo(() => {
    if (!isDark) return lightCss;
    return customCSS
      ? convertCssToWeChatDarkMode(lightCss)
      : withImageLayoutFallbackCss(getThemeCSS(themeId, true));
  }, [isDark, lightCss, customCSS, getThemeCSS, themeId]);
  const baseCss = useMemo(() => buildBaseCss(isDark), [isDark]);

  // SVG 强调色始终从浅色主题 CSS 提取，与主预览一致
  const parser = useMemo(
    () =>
      createMarkdownParser({
        mathRenderer: "katex",
        svgAccentColor: resolveThemeAccentColor(lightCss),
      }),
    [lightCss],
  );

  const renderedHtml = useMemo(() => {
    if (!content.trim()) return "";
    const ctx = resolveArticleSnippetContext(
      articleMarkdown,
      currentFile?.title || currentFile?.name,
    );
    const expanded = expandSnippet(content, ctx).text;
    const rawHtml = parser.render(expanded, {
      articleVars: { wordCount: ctx.wordCount, readTime: ctx.readTime },
    });
    return processHtml(rawHtml, themeCss, false, false);
  }, [content, parser, themeCss, articleMarkdown, currentFile]);

  useEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe) return;
    let cleanupJustify: (() => void) | null = null;
    const sync = () => {
      const doc = iframe.contentDocument;
      if (!doc) return;
      const baseEl = doc.getElementById("base-style");
      if (baseEl && baseEl.textContent !== baseCss)
        baseEl.textContent = baseCss;
      const themeEl = doc.getElementById("theme-style");
      if (themeEl && themeEl.textContent !== themeCss)
        themeEl.textContent = themeCss;
      const root = doc.getElementById("preview-root");
      if (root) {
        root.innerHTML =
          renderedHtml ||
          '<p style="color:#94a3b8;font-size:13px;text-align:center;margin-top:40px;">暂无内容可预览</p>';
        cleanupJustify?.();
        cleanupJustify = justifyImageRowsForPreview(root);
      }
    };
    if (iframe.contentDocument?.getElementById("preview-root")) sync();
    iframe.addEventListener("load", sync);
    return () => {
      iframe.removeEventListener("load", sync);
      cleanupJustify?.();
    };
  }, [renderedHtml, themeCss, baseCss]);

  return (
    <iframe
      ref={iframeRef}
      className="snippet-preview-frame"
      title="片段排版预览"
      srcDoc={STATIC_SHELL_DOC}
      sandbox="allow-same-origin"
    />
  );
});
