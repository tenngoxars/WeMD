import { useEffect, useMemo, useRef, useState } from "react";
import { GripVertical, Plus } from "lucide-react";
import {
  inspectSnippetVisual,
  type Snippet,
} from "../../../services/snippets/snippetTypes";

interface SnippetSidebarProps {
  snippets: Snippet[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onCreate: () => void;
  onReorder: (
    fromId: string,
    toId: string,
    position: "before" | "after",
  ) => void;
}

interface ItemMetric {
  id: string;
  el: HTMLButtonElement;
  top: number;
  height: number;
  centerY: number;
}

interface DragSession {
  pointerId: number;
  startY: number;
  latestY: number;
  fromIndex: number;
  toIndex: number;
  metrics: ItemMetric[];
  slotHeight: number;
  minDeltaY: number;
  maxDeltaY: number;
  activated: boolean;
  rafId: number | null;
}

export function SnippetSidebar({
  snippets,
  selectedId,
  onSelect,
  onCreate,
  onReorder,
}: SnippetSidebarProps) {
  const listRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef(new Map<string, HTMLButtonElement>());
  const suppressClickRef = useRef(false);
  const sessionRef = useRef<DragSession | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);

  const visuals = useMemo(
    () => snippets.map((item) => inspectSnippetVisual(item.content)),
    [snippets],
  );

  const latestRef = useRef({ snippets, onReorder });
  latestRef.current = { snippets, onReorder };

  useEffect(() => {
    const flushFrame = () => {
      const s = sessionRef.current;
      if (!s) return;
      s.rafId = null;

      const deltaY = Math.max(
        s.minDeltaY,
        Math.min(s.maxDeltaY, s.latestY - s.startY),
      );
      const dragged = s.metrics[s.fromIndex];
      dragged.el.style.transform = `translate3d(0, ${deltaY}px, 0) scale(1.015)`;

      const draggedCenter = dragged.centerY + deltaY;
      let nextIndex = s.fromIndex;
      if (deltaY > 0) {
        for (let i = s.fromIndex + 1; i < s.metrics.length; i += 1) {
          if (draggedCenter > s.metrics[i].centerY) nextIndex = i;
        }
      } else if (deltaY < 0) {
        for (let i = s.fromIndex - 1; i >= 0; i -= 1) {
          if (draggedCenter < s.metrics[i].centerY) nextIndex = i;
        }
      }

      if (nextIndex !== s.toIndex) {
        s.toIndex = nextIndex;
        for (let i = 0; i < s.metrics.length; i += 1) {
          if (i === s.fromIndex) continue;
          const shift =
            nextIndex > s.fromIndex && i > s.fromIndex && i <= nextIndex
              ? -s.slotHeight
              : nextIndex < s.fromIndex && i >= nextIndex && i < s.fromIndex
                ? s.slotHeight
                : 0;
          s.metrics[i].el.style.transform = `translate3d(0, ${shift}px, 0)`;
        }
      }
    };

    const finishDrag = (commit: boolean) => {
      const s = sessionRef.current;
      if (!s) return;
      sessionRef.current = null;
      if (s.rafId !== null) cancelAnimationFrame(s.rafId);

      listRef.current?.classList.remove("is-reordering");
      for (const m of s.metrics) {
        m.el.classList.remove("is-dragging");
        m.el.style.transform = "";
      }

      if (commit && s.activated && s.toIndex !== s.fromIndex) {
        const { snippets: list, onReorder: reorder } = latestRef.current;
        const fromItem = list[s.fromIndex];
        const toItem = list[s.toIndex];
        if (fromItem && toItem) {
          reorder(
            fromItem.id,
            toItem.id,
            s.toIndex > s.fromIndex ? "after" : "before",
          );
        }
      }

      if (s.activated) {
        setDraggingId(null);
        requestAnimationFrame(() => {
          suppressClickRef.current = false;
        });
      }
    };

    const onMove = (e: PointerEvent) => {
      const s = sessionRef.current;
      if (!s || e.pointerId !== s.pointerId) return;
      s.latestY = e.clientY;
      if (!s.activated) {
        if (Math.abs(e.clientY - s.startY) < 4) return;
        s.activated = true;
        suppressClickRef.current = true;
        setDraggingId(s.metrics[s.fromIndex].id);
        listRef.current?.classList.add("is-reordering");
        s.metrics[s.fromIndex].el.classList.add("is-dragging");
      }
      if (s.rafId === null) s.rafId = requestAnimationFrame(flushFrame);
    };

    const onUp = (e: PointerEvent) => {
      if (sessionRef.current?.pointerId === e.pointerId) finishDrag(true);
    };
    const onCancel = (e: PointerEvent) => {
      if (sessionRef.current?.pointerId === e.pointerId) finishDrag(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && sessionRef.current?.activated) {
        e.stopPropagation();
        finishDrag(false);
      }
    };

    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, []);

  const handlePointerDown = (
    e: React.PointerEvent<HTMLButtonElement>,
    index: number,
  ) => {
    if (e.button !== 0 || snippets.length < 2) return;
    const metrics: ItemMetric[] = [];
    for (const item of snippets) {
      const el = itemRefs.current.get(item.id);
      if (!el) return;
      const rect = el.getBoundingClientRect();
      metrics.push({
        id: item.id,
        el,
        top: rect.top,
        height: rect.height,
        centerY: rect.top + rect.height / 2,
      });
    }
    const gap = Math.max(
      0,
      metrics[1].top - (metrics[0].top + metrics[0].height),
    );
    const cur = metrics[index];
    const last = metrics[metrics.length - 1];
    sessionRef.current = {
      pointerId: e.pointerId,
      startY: e.clientY,
      latestY: e.clientY,
      fromIndex: index,
      toIndex: index,
      metrics,
      slotHeight: cur.height + gap,
      minDeltaY: metrics[0].top - cur.top - 6,
      maxDeltaY: last.top + last.height - (cur.top + cur.height) + 6,
      activated: false,
      rafId: null,
    };
  };

  return (
    <aside className="snippet-sidebar" aria-label="片段列表">
      <div className="snippet-sidebar-top">
        <button type="button" className="snippet-new-btn" onClick={onCreate}>
          <Plus size={14} strokeWidth={2.2} />
          <span>新建片段</span>
        </button>
      </div>

      <div
        ref={listRef}
        className={`snippet-list${draggingId ? " is-reordering" : ""}`}
        role="listbox"
        aria-label="所有片段"
      >
        {snippets.length === 0 ? (
          <div className="snippet-list-empty">
            还没有片段，点上方新建你的第一条常用块
          </div>
        ) : (
          snippets.map((item, i) => {
            const visual = visuals[i];
            const isSelected = item.id === selectedId;
            return (
              <button
                key={item.id}
                ref={(el) => {
                  if (el) itemRefs.current.set(item.id, el);
                  else itemRefs.current.delete(item.id);
                }}
                type="button"
                role="option"
                aria-selected={isSelected}
                className={`snippet-list-item${isSelected ? " active" : ""}${draggingId === item.id ? " is-dragging" : ""}`}
                onPointerDown={(e) => handlePointerDown(e, i)}
                onClick={() => {
                  if (!suppressClickRef.current) onSelect(item.id);
                }}
              >
                {snippets.length > 1 && (
                  <span className="snippet-drag-handle" aria-hidden="true">
                    <GripVertical size={12} />
                  </span>
                )}
                {visual.thumbnailUrl && (
                  <img
                    src={visual.thumbnailUrl}
                    alt=""
                    className="snippet-list-thumb"
                    draggable={false}
                  />
                )}
                <span className="snippet-list-meta">
                  <span className="snippet-list-title-row">
                    <span className="snippet-list-name">{item.name}</span>
                    {item.trigger && (
                      <span className="snippet-list-trigger">
                        /{item.trigger}
                      </span>
                    )}
                  </span>
                  <span className="snippet-list-sub">{visual.summary}</span>
                </span>
              </button>
            );
          })
        )}
      </div>
    </aside>
  );
}
