import { useEffect, useImperativeHandle, useRef, forwardRef } from "react";
import {
  EditorView,
  keymap,
  placeholder as cmPlaceholder,
} from "@codemirror/view";
import { EditorState } from "@codemirror/state";
import { history, defaultKeymap, historyKeymap } from "@codemirror/commands";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import {
  wechatMarkdownHighlighting,
  wechatMarkdownHighlightingDark,
} from "../markdownTheme";
import { underlineExtension } from "../markdownUnderline";
import { mathExtension } from "../markdownMath";
import { useUITheme } from "../../../hooks/useUITheme";

export interface SnippetCodeEditorHandle {
  focus: () => void;
  insertAtCursor: (text: string) => void;
}

interface SnippetCodeEditorProps {
  snippetId: string;
  value: string;
  onChange: (next: string) => void;
  onUploadImage: (file: File) => void;
}

const snippetEditorTheme = EditorView.theme({
  "&": {
    height: "100%",
    fontSize: "13.5px",
    backgroundColor: "transparent",
    color: "var(--text-primary)",
  },
  "&.cm-focused": { outline: "none" },
  ".cm-scroller": {
    fontFamily: "var(--font-mono)",
    lineHeight: "1.75",
    padding: "16px 20px",
    overflow: "auto",
  },
  ".cm-content": { caretColor: "var(--accent-primary)", padding: "0" },
  ".cm-line": { padding: "0" },
  ".cm-placeholder": {
    color: "var(--text-tertiary)",
    fontFamily: "var(--font-sans)",
  },
  ".cm-selectionBackground, &.cm-focused .cm-selectionBackground": {
    backgroundColor:
      "color-mix(in srgb, var(--accent-primary) 20%, transparent) !important",
  },
});

export const SnippetCodeEditor = forwardRef<
  SnippetCodeEditorHandle,
  SnippetCodeEditorProps
>(function SnippetCodeEditor(
  { snippetId, value, onChange, onUploadImage },
  ref,
) {
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const onChangeRef = useRef(onChange);
  const onUploadRef = useRef(onUploadImage);
  const uiTheme = useUITheme((s) => s.theme);
  onChangeRef.current = onChange;
  onUploadRef.current = onUploadImage;

  useImperativeHandle(
    ref,
    () => ({
      focus: () => viewRef.current?.focus(),
      insertAtCursor: (text: string) => {
        const view = viewRef.current;
        if (!view) return;
        const { from, to } = view.state.selection.main;
        view.dispatch({
          changes: { from, to, insert: text },
          selection: { anchor: from + text.length, head: from + text.length },
        });
        view.focus();
      },
    }),
    [],
  );

  // 切换片段或明暗主题时重建编辑器状态，保证撤销历史按片段隔离
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const view = new EditorView({
      parent: host,
      state: EditorState.create({
        doc: value,
        extensions: [
          history(),
          keymap.of([...defaultKeymap, ...historyKeymap]),
          markdown({
            base: markdownLanguage,
            extensions: [underlineExtension, mathExtension],
          }),
          uiTheme === "dark"
            ? wechatMarkdownHighlightingDark
            : wechatMarkdownHighlighting,
          snippetEditorTheme,
          EditorView.lineWrapping,
          cmPlaceholder("输入 Markdown 内容，或直接拖入、粘贴图片…"),
          EditorView.updateListener.of((u) => {
            if (u.docChanged) onChangeRef.current(u.state.doc.toString());
          }),
          EditorView.domEventHandlers({
            paste: (event) => {
              for (const item of event.clipboardData?.items ?? []) {
                if (item.type.startsWith("image/")) {
                  const file = item.getAsFile();
                  if (file) {
                    event.preventDefault();
                    onUploadRef.current(file);
                    return;
                  }
                }
              }
            },
          }),
        ],
      }),
    });
    viewRef.current = view;
    return () => {
      view.destroy();
      viewRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snippetId, uiTheme]);

  // 外部更新（如图片上传写入）同步到当前 EditorView
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const current = view.state.doc.toString();
    if (current !== value) {
      view.dispatch({
        changes: { from: 0, to: current.length, insert: value },
      });
    }
  }, [value]);

  return <div ref={hostRef} className="snippet-cm-host" />;
});
