import { useEffect, useMemo, useRef } from "react";
import { Plus } from "lucide-react";
import {
  inspectSnippetVisual,
  type Snippet,
} from "../../../services/snippets/snippetTypes";
import type { SlashTriggerAnchor } from "./slashSnippetExtension";
import { SnippetRowContent } from "./SnippetRowContent";
import "./SnippetMenus.css";

interface SlashSnippetMenuProps {
  anchor: SlashTriggerAnchor | null;
  snippets: Snippet[];
  activeIndex: number;
  onActiveIndexChange: (index: number) => void;
  onSelect: (snippet: Snippet) => void;
  onCreateNew: (initialName: string) => void;
}

const MENU_WIDTH = 280;
const MENU_MAX_HEIGHT = 276;
const MARGIN = 12;
const GAP = 6;

export function SlashSnippetMenu({
  anchor,
  snippets,
  activeIndex,
  onActiveIndexChange,
  onSelect,
  onCreateNew,
}: SlashSnippetMenuProps) {
  const listRef = useRef<HTMLDivElement>(null);
  const visuals = useMemo(
    () => snippets.map((item) => inspectSnippetVisual(item.content)),
    [snippets],
  );

  useEffect(() => {
    if (!anchor) return;
    listRef.current
      ?.querySelector<HTMLElement>(`[data-slash-index="${activeIndex}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [anchor, activeIndex]);

  if (!anchor) return null;

  const vw = typeof window !== "undefined" ? window.innerWidth : 1200;
  const vh = typeof window !== "undefined" ? window.innerHeight : 800;
  const width = Math.min(MENU_WIDTH, vw - MARGIN * 2);
  const spaceBelow = vh - anchor.bottom - GAP - MARGIN;
  const spaceAbove = anchor.top - GAP - MARGIN;
  const openBelow = spaceBelow >= 180 || spaceBelow >= spaceAbove;
  const maxHeight = Math.min(
    MENU_MAX_HEIGHT,
    Math.max(120, openBelow ? spaceBelow : spaceAbove),
  );
  const left = Math.max(MARGIN, Math.min(anchor.left, vw - width - MARGIN));
  const top = openBelow
    ? anchor.bottom + GAP
    : Math.max(MARGIN, anchor.top - GAP - maxHeight);

  const activeVisual = visuals[activeIndex];

  return (
    <div
      className="slash-snippet-menu"
      role="listbox"
      aria-label="内容片段快捷插入"
      style={{ left, top, width, maxHeight }}
      onMouseDown={(e) => e.preventDefault()}
    >
      <div className="slash-snippet-header">
        <span>插入片段</span>
        {anchor.query && (
          <span className="slash-snippet-query">/{anchor.query}</span>
        )}
      </div>

      {snippets.length === 0 ? (
        <div className="slash-snippet-empty">
          <span>未找到匹配的片段</span>
          <button
            type="button"
            className="slash-snippet-create-btn"
            onClick={() => onCreateNew(anchor.query)}
          >
            <Plus size={13} />
            <span>新建片段</span>
          </button>
        </div>
      ) : (
        <>
          <div ref={listRef} className="slash-snippet-list">
            {snippets.map((snippet, i) => (
              <button
                key={snippet.id}
                type="button"
                role="option"
                aria-selected={i === activeIndex}
                data-slash-index={i}
                className={`slash-snippet-item${i === activeIndex ? " active" : ""}`}
                onMouseEnter={() => onActiveIndexChange(i)}
                onClick={() => onSelect(snippet)}
              >
                <SnippetRowContent snippet={snippet} visual={visuals[i]} />
              </button>
            ))}
          </div>
          {activeVisual && (
            <div className="slash-snippet-footer">
              <span className="slash-snippet-summary">
                {activeVisual.summary}
              </span>
              <span className="slash-snippet-hint">↵ 插入</span>
            </div>
          )}
        </>
      )}
    </div>
  );
}
