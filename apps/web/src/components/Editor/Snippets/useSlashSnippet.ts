import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { EditorView } from "codemirror";
import { isolateHistory } from "@codemirror/commands";
import { EditorView as CmEditorView } from "@codemirror/view";
import { useSnippetStore } from "../../../store/snippetStore";
import { useFileStore } from "../../../store/fileStore";
import {
  buildEditorSnippetInsertion,
  filterSnippets,
  resolveArticleSnippetContext,
} from "../../../services/snippets/snippetExpand";
import type { Snippet } from "../../../services/snippets/snippetTypes";
import {
  slashSnippetExtension,
  type SlashTriggerAnchor,
} from "./slashSnippetExtension";

interface UseSlashSnippetOptions {
  viewRef: React.RefObject<EditorView | null>;
  onCreateFromSlash: (initialName: string) => void;
}

export function useSlashSnippet({
  viewRef,
  onCreateFromSlash,
}: UseSlashSnippetOptions) {
  const snippets = useSnippetStore((s) => s.snippets);
  const [anchor, setAnchor] = useState<SlashTriggerAnchor | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);

  const filteredSnippets = useMemo(
    () => (anchor ? filterSnippets(snippets, anchor.query) : []),
    [anchor, snippets],
  );

  useEffect(() => {
    setActiveIndex(0);
  }, [anchor?.query, anchor?.from]);

  // 用 ref 给 CM6 keymap 读取最新状态，避免重建 EditorView
  const stateRef = useRef({ anchor, filtered: filteredSnippets, activeIndex });
  stateRef.current = { anchor, filtered: filteredSnippets, activeIndex };

  const insertSnippet = useCallback(
    (snippet: Snippet, replaceRange?: { from: number; to: number }) => {
      const view = viewRef.current;
      if (!view) return;
      const doc = view.state.doc.toString();
      const sel = view.state.selection.main;
      const file = useFileStore.getState().currentFile;
      const insertion = buildEditorSnippetInsertion(
        doc,
        replaceRange?.from ?? sel.from,
        replaceRange?.to ?? sel.to,
        snippet.content,
        resolveArticleSnippetContext(doc, file?.title || file?.name),
      );
      view.dispatch({
        changes: {
          from: insertion.from,
          to: insertion.to,
          insert: insertion.insert,
        },
        selection: { anchor: insertion.cursorPos, head: insertion.cursorPos },
        annotations: isolateHistory.of("full"),
        effects: CmEditorView.scrollIntoView(insertion.cursorPos, {
          y: "nearest",
        }),
      });
      setAnchor(null);
      view.focus();
    },
    [viewRef],
  );

  const selectFromSlash = useCallback(
    (snippet: Snippet) => {
      const cur = stateRef.current.anchor;
      insertSnippet(snippet, cur ? { from: cur.from, to: cur.to } : undefined);
    },
    [insertSnippet],
  );

  const selectFromSlashRef = useRef(selectFromSlash);
  selectFromSlashRef.current = selectFromSlash;

  const createFromSlash = useCallback(
    (initialName: string) => {
      const view = viewRef.current;
      const cur = stateRef.current.anchor;
      if (view && cur) {
        view.dispatch({
          changes: { from: cur.from, to: cur.to, insert: "" },
          selection: { anchor: cur.from, head: cur.from },
        });
      }
      setAnchor(null);
      onCreateFromSlash(initialName);
    },
    [viewRef, onCreateFromSlash],
  );

  const extension = useMemo(
    () =>
      slashSnippetExtension({
        onTriggerChange: setAnchor,
        isMenuOpen: () => stateRef.current.anchor !== null,
        onMove: (delta) => {
          const total = stateRef.current.filtered.length;
          if (!total) return false;
          setActiveIndex((prev) => (prev + delta + total) % total);
          return true;
        },
        onConfirm: () => {
          const { filtered, activeIndex: idx } = stateRef.current;
          const picked = filtered[idx];
          if (!picked) return false;
          selectFromSlashRef.current(picked);
          return true;
        },
        onDismiss: () => {
          setAnchor(null);
          return true;
        },
      }),
    [],
  );

  return {
    anchor,
    filteredSnippets,
    activeIndex,
    setActiveIndex,
    extension,
    insertSnippet,
    selectFromSlash,
    createFromSlash,
  };
}
