import { EditorView, ViewPlugin, keymap } from "@codemirror/view";
import { Prec, type Extension } from "@codemirror/state";
import { scanProtectedLines } from "../../../services/snippets/snippetExpand";

export interface SlashTriggerMatch {
  from: number;
  to: number;
  query: string;
}

export interface SlashTriggerAnchor extends SlashTriggerMatch {
  left: number;
  top: number;
  bottom: number;
}

const SLASH_LINE_RE = /^(\s*)\/([^\s/]*)$/;

/** 纯函数检测：仅在行首空白后输入单个 '/' 且不在代码块/frontmatter/公式块内时触发 */
export const detectSlashTrigger = (
  doc: string,
  pos: number,
): SlashTriggerMatch | null => {
  if (pos <= 0 || pos > doc.length) return null;
  const lineStart = doc.lastIndexOf("\n", pos - 1) + 1;
  const match = doc.slice(lineStart, pos).match(SLASH_LINE_RE);
  if (!match || scanProtectedLines(doc.slice(0, lineStart))) return null;
  return { from: lineStart + match[1].length, to: pos, query: match[2] ?? "" };
};

export interface SlashSnippetHandlers {
  onTriggerChange: (anchor: SlashTriggerAnchor | null) => void;
  isMenuOpen: () => boolean;
  onMove: (delta: -1 | 1) => boolean;
  onConfirm: () => boolean;
  onDismiss: () => boolean;
}

const sameAnchor = (
  a: SlashTriggerAnchor | null,
  b: SlashTriggerAnchor | null,
) =>
  a === b ||
  (Boolean(a && b) &&
    a!.from === b!.from &&
    a!.to === b!.to &&
    a!.query === b!.query &&
    Math.abs(a!.left - b!.left) < 1 &&
    Math.abs(a!.top - b!.top) < 1 &&
    Math.abs(a!.bottom - b!.bottom) < 1);

export const slashSnippetExtension = (
  handlers: SlashSnippetHandlers,
): Extension => {
  let dismissedAtFrom: number | null = null;
  let lastAnchor: SlashTriggerAnchor | null = null;

  const emit = (next: SlashTriggerAnchor | null) => {
    if (sameAnchor(lastAnchor, next)) return;
    lastAnchor = next;
    handlers.onTriggerChange(next);
  };

  const evaluate = (view: EditorView) => {
    const sel = view.state.selection.main;
    if (!view.hasFocus || view.composing || !sel.empty) {
      emit(null);
      return;
    }

    const match = detectSlashTrigger(view.state.doc.toString(), sel.head);
    if (!match) {
      dismissedAtFrom = null;
      emit(null);
      return;
    }
    if (dismissedAtFrom === match.from) {
      emit(null);
      return;
    }

    const coords = view.coordsAtPos(match.from);
    const bounds = view.scrollDOM.getBoundingClientRect();
    if (!coords || coords.bottom < bounds.top || coords.top > bounds.bottom) {
      emit(null);
      return;
    }
    emit({
      ...match,
      left: coords.left,
      top: coords.top,
      bottom: coords.bottom,
    });
  };

  const plugin = ViewPlugin.define((view) => ({
    refresh: () => evaluate(view),
    hide: () => emit(null),
  }));

  const guard = (fn: () => boolean) => () =>
    handlers.isMenuOpen() ? fn() : false;

  return [
    plugin,
    Prec.highest(
      keymap.of([
        { key: "ArrowDown", run: guard(() => handlers.onMove(1)) },
        { key: "ArrowUp", run: guard(() => handlers.onMove(-1)) },
        { key: "Enter", run: guard(handlers.onConfirm) },
        { key: "Tab", run: guard(handlers.onConfirm) },
        {
          key: "Escape",
          run: guard(() => {
            dismissedAtFrom = lastAnchor?.from ?? null;
            emit(null);
            return handlers.onDismiss();
          }),
        },
      ]),
    ),
    EditorView.updateListener.of((update) => {
      if (
        !update.docChanged &&
        !update.selectionSet &&
        !update.focusChanged &&
        !update.geometryChanged
      ) {
        return;
      }
      if (dismissedAtFrom !== null && update.docChanged) {
        dismissedAtFrom = update.changes.mapPos(dismissedAtFrom);
      }
      update.view.plugin(plugin)?.refresh();
    }),
    EditorView.domEventHandlers({
      scroll: (_e, view) => view.plugin(plugin)?.refresh(),
      compositionend: (_e, view) => view.plugin(plugin)?.refresh(),
      blur: (_e, view) => {
        // 允许鼠标点击浮层项完成 mousedown，再隐藏
        setTimeout(() => {
          if (!view.hasFocus) view.plugin(plugin)?.hide();
        }, 120);
      },
    }),
  ];
};
