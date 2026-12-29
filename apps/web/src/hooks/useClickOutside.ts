import { useEffect, useRef, type RefObject } from "react";

type ElementRef = RefObject<HTMLElement | null>;

/**
 * 监听外部 mousedown（可选同时监听 Escape）以关闭浮层/下拉菜单。
 * 通过 ref 读取最新 onClose，调用方无需为回调额外包 useCallback。
 */
export function useClickOutside(
  refs: ElementRef | readonly ElementRef[],
  enabled: boolean,
  onClose: () => void,
  options?: { escape?: boolean },
): void {
  const refsRef = useRef(refs);
  refsRef.current = refs;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const escape = options?.escape ?? false;

  useEffect(() => {
    if (!enabled) return;

    const handleMouseDown = (event: MouseEvent) => {
      const target = event.target as Node | null;
      const list = Array.isArray(refsRef.current)
        ? refsRef.current
        : [refsRef.current];
      if (target && list.some((r) => r.current?.contains(target))) return;
      onCloseRef.current();
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCloseRef.current();
    };

    document.addEventListener("mousedown", handleMouseDown);
    if (escape) document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleMouseDown);
      if (escape) document.removeEventListener("keydown", handleKeyDown);
    };
  }, [enabled, escape]);
}
