import { useEffect, useRef, useState } from "react";
import { Blocks, Pencil, Plus, SlidersHorizontal } from "lucide-react";
import { useSnippetStore } from "../../../store/snippetStore";
import {
  inspectSnippetVisual,
  type Snippet,
} from "../../../services/snippets/snippetTypes";
import { SnippetRowContent } from "./SnippetRowContent";
import { useClickOutside } from "../../../hooks/useClickOutside";
import "./SnippetMenus.css";

interface SnippetDropdownProps {
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
  onInsertSnippet: (snippet: Snippet) => void;
  onSaveSelectionAsSnippet: () => void;
  onOpenManager: (editId?: string) => void;
  getSelectedText: () => string;
}

export function SnippetDropdown({
  open,
  onToggle,
  onClose,
  onInsertSnippet,
  onSaveSelectionAsSnippet,
  onOpenManager,
  getSelectedText,
}: SnippetDropdownProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const snippets = useSnippetStore((s) => s.snippets);
  const [hasSelection, setHasSelection] = useState(false);

  useEffect(() => {
    if (open) setHasSelection(Boolean(getSelectedText().trim()));
  }, [open, getSelectedText]);

  useClickOutside(containerRef, open, onClose);

  return (
    <div className="md-toolbar-dropdown-container" ref={containerRef}>
      <button
        type="button"
        className={`md-toolbar-btn ${open ? "active" : ""}`}
        onClick={onToggle}
        aria-label="内容片段"
        aria-expanded={open}
        data-tooltip="内容片段（行首输入 /）"
      >
        <Blocks size={16} />
      </button>

      {open && (
        <div className="md-toolbar-dropdown-menu snippet-dropdown">
          <div className="snippet-dropdown-list">
            {snippets.length === 0 ? (
              <div className="snippet-dropdown-empty">
                还没有片段，点下方管理新建
              </div>
            ) : (
              snippets.map((snippet) => {
                const visual = inspectSnippetVisual(snippet.content);
                return (
                  <div key={snippet.id} className="snippet-dropdown-row">
                    <button
                      type="button"
                      className="md-toolbar-dropdown-item snippet-dropdown-item"
                      onClick={() => {
                        onInsertSnippet(snippet);
                        onClose();
                      }}
                      title={visual.summary}
                    >
                      <SnippetRowContent snippet={snippet} visual={visual} />
                    </button>
                    <button
                      type="button"
                      className="snippet-dropdown-edit"
                      aria-label={`编辑片段 ${snippet.name}`}
                      title="编辑片段"
                      onClick={(e) => {
                        e.stopPropagation();
                        onClose();
                        onOpenManager(snippet.id);
                      }}
                    >
                      <Pencil size={12} />
                    </button>
                  </div>
                );
              })
            )}
          </div>

          <div className="snippet-dropdown-footer">
            {hasSelection && (
              <button
                type="button"
                className="md-toolbar-dropdown-item snippet-dropdown-action is-highlighted"
                onClick={() => {
                  onClose();
                  onSaveSelectionAsSnippet();
                }}
              >
                <Plus size={14} />
                <span>存选中内容为片段</span>
              </button>
            )}
            <button
              type="button"
              className="md-toolbar-dropdown-item snippet-dropdown-action"
              onClick={() => {
                onClose();
                onOpenManager();
              }}
            >
              <SlidersHorizontal size={14} />
              <span>管理片段…</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
