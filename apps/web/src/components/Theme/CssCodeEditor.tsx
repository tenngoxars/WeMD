import { useEffect, useMemo, useRef, useState } from "react";
import { EditorState, Compartment, Transaction } from "@codemirror/state";
import {
  EditorView,
  keymap,
  lineNumbers,
  highlightActiveLine,
  highlightActiveLineGutter,
  placeholder as cmPlaceholder,
} from "@codemirror/view";
import {
  defaultKeymap,
  history,
  historyKeymap,
  indentWithTab,
} from "@codemirror/commands";
import { bracketMatching, indentOnInput } from "@codemirror/language";
import { searchKeymap, highlightSelectionMatches } from "@codemirror/search";
import { css as cssLang } from "@codemirror/lang-css";
import { githubDark, githubLight } from "@uiw/codemirror-theme-github";
import { AlertTriangle, ChevronDown, ChevronUp, Info } from "lucide-react";
import { useUITheme } from "../../hooks/useUITheme";
import { lintWechatCss } from "./wechatCssLinter";
import "./CssCodeEditor.css";

interface CssCodeEditorProps {
  value: string;
  onChange: (value: string) => void;
  readOnly?: boolean;
  placeholder?: string;
  compact?: boolean;
  minHeight?: number;
}

const DEFAULT_CSS_PLACEHOLDER =
  "/* 作用域以 #wemd 开头，如 #wemd h2 .content、#wemd pre.custom */\n/* 主题色变量：var(--wemd-primary-color) */";

export function CssCodeEditor({
  value,
  onChange,
  readOnly = false,
  placeholder = DEFAULT_CSS_PLACEHOLDER,
  compact = false,
  minHeight = 220,
}: CssCodeEditorProps) {
  const uiTheme = useUITheme((state) => state.theme);
  const isDark = uiTheme === "dark";

  const containerRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const themeCompartmentRef = useRef(new Compartment());
  const readOnlyCompartmentRef = useRef(new Compartment());
  const onChangeRef = useRef(onChange);
  const isSyncingExternalRef = useRef(false);

  const [showLintDetails, setShowLintDetails] = useState(false);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  const issues = useMemo(
    () => (readOnly ? [] : lintWechatCss(value)),
    [readOnly, value],
  );
  const warningCount = useMemo(
    () => issues.filter((item) => item.severity === "warning").length,
    [issues],
  );

  // 初始化 CodeMirror 6 实例
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const baseTheme = EditorView.theme({
      "&": {
        fontSize: "12.5px",
        fontFamily: "var(--font-mono)",
        height: "100%",
        backgroundColor: "var(--bg-primary)",
      },
      ".cm-scroller": {
        fontFamily: "var(--font-mono)",
        lineHeight: "1.6",
        overflow: "auto",
      },
      ".cm-content": {
        padding: "10px 0",
        fontVariantLigatures: "none",
      },
      ".cm-gutters": {
        backgroundColor: "var(--bg-secondary)",
        borderRight: "1px solid var(--border-light)",
        color: "var(--text-tertiary)",
      },
      "&.cm-focused": {
        outline: "none",
      },
    });

    const state = EditorState.create({
      doc: value,
      extensions: [
        lineNumbers(),
        highlightActiveLineGutter(),
        highlightActiveLine(),
        history(),
        indentOnInput(),
        bracketMatching(),
        highlightSelectionMatches(),
        EditorView.lineWrapping,
        cssLang(),
        cmPlaceholder(placeholder),
        keymap.of([
          indentWithTab,
          ...defaultKeymap,
          ...historyKeymap,
          ...searchKeymap,
        ]),
        baseTheme,
        themeCompartmentRef.current.of(isDark ? githubDark : githubLight),
        readOnlyCompartmentRef.current.of([
          EditorState.readOnly.of(readOnly),
          EditorView.editable.of(!readOnly),
        ]),
        EditorView.updateListener.of((update) => {
          if (!update.docChanged || isSyncingExternalRef.current) return;
          onChangeRef.current(update.state.doc.toString());
        }),
      ],
    });

    const view = new EditorView({
      state,
      parent: container,
    });
    viewRef.current = view;

    return () => {
      view.destroy();
      viewRef.current = null;
    };
    // 仅在挂载/卸载时重建编辑器，动态属性通过 Compartment 更新
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 同步深浅色主题
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: themeCompartmentRef.current.reconfigure(
        isDark ? githubDark : githubLight,
      ),
    });
  }, [isDark]);

  // 同步只读状态
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: readOnlyCompartmentRef.current.reconfigure([
        EditorState.readOnly.of(readOnly),
        EditorView.editable.of(!readOnly),
      ]),
    });
  }, [readOnly]);

  // 同步外部受控 value（跳过 updateListener 并不写入撤销历史，避免切主题后撤销串回旧主题）
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const currentDoc = view.state.doc.toString();
    if (currentDoc === value) return;

    isSyncingExternalRef.current = true;
    try {
      view.dispatch({
        changes: { from: 0, to: currentDoc.length, insert: value },
        annotations: Transaction.addToHistory.of(false),
      });
    } finally {
      isSyncingExternalRef.current = false;
    }
  }, [value]);

  const jumpToLine = (lineNumber: number) => {
    const view = viewRef.current;
    if (!view) return;
    const safeLine = Math.max(1, Math.min(lineNumber, view.state.doc.lines));
    const line = view.state.doc.line(safeLine);
    view.dispatch({
      selection: { anchor: line.from },
      scrollIntoView: true,
    });
    view.focus();
  };

  return (
    <div
      className={`css-code-editor ${compact ? "compact" : ""} ${readOnly ? "readonly" : ""}`}
      data-testid="css-code-editor"
    >
      {!readOnly && issues.length > 0 && (
        <div className="css-editor-toolbar">
          <div className="css-toolbar-spacer" />
          <button
            type="button"
            className={`css-lint-pill ${warningCount > 0 ? "warn" : "info"}`}
            onClick={() => setShowLintDetails((prev) => !prev)}
            title="点击查看微信不支持的 CSS 语法详情"
          >
            {warningCount > 0 ? (
              <AlertTriangle size={13} />
            ) : (
              <Info size={13} />
            )}
            <span>检测到 {issues.length} 项微信不支持的样式</span>
            {showLintDetails ? (
              <ChevronUp size={12} />
            ) : (
              <ChevronDown size={12} />
            )}
          </button>
        </div>
      )}

      <div
        ref={containerRef}
        className="css-editor-surface"
        style={{ minHeight: `${minHeight}px` }}
      />

      {showLintDetails && issues.length > 0 && (
        <div className="css-lint-panel" role="region" aria-label="微信兼容检查">
          {issues.map((issue) => (
            <button
              key={issue.id}
              type="button"
              className={`css-lint-item ${issue.severity}`}
              onClick={() => jumpToLine(issue.line)}
            >
              <span className="css-lint-line">第 {issue.line} 行</span>
              <span className="css-lint-text">
                <strong>{issue.message}</strong>
                <span className="css-lint-suggestion">{issue.suggestion}</span>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
