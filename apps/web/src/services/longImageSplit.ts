/**
 * 长图智能分页：按块边界尽量装满，单块过高时退到内部行边界。
 * 页尾标题移到下一页；放不下的原子块单独成页，允许超页。
 */

export interface SplitPage {
  top: number;
  bottom: number;
}

interface BlockUnit {
  top: number;
  bottom: number;
  heading: boolean;
  element: Element;
}

// 这些块整体保留，不在内部切分（表格行与代码行由 collectInnerCuts 兜底）
const ATOMIC_TAGS: Record<string, true> = {
  TABLE: true,
  PRE: true,
  FIGURE: true,
  IMG: true,
  SVG: true,
  VIDEO: true,
  IFRAME: true,
};

/** 根节点下可能还有一层承接内边距的包装，逐层下钻到真正的块列表 */
const getBlockElements = (root: Element): Element[] => {
  let blocks = Array.from(root.children);
  while (blocks.length === 1) {
    const only = blocks[0];
    if (ATOMIC_TAGS[only.tagName] || only.classList.contains("table-container"))
      break;
    const hasOwnText = Array.from(only.childNodes).some(
      (node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim(),
    );
    if (hasOwnText || only.children.length === 0) break;
    blocks = Array.from(only.children);
  }
  return blocks;
};

const collectUnits = (container: HTMLElement): BlockUnit[] => {
  const root = container.firstElementChild;
  if (!root) return [];
  const origin = container.getBoundingClientRect().top;
  return getBlockElements(root)
    .map((element) => {
      const rect = element.getBoundingClientRect();
      return {
        element,
        top: rect.top - origin,
        bottom: rect.bottom - origin,
        heading: /^H[1-6]$/.test(element.tagName),
      };
    })
    .filter((unit) => unit.bottom - unit.top > 0.5)
    .sort((a, b) => a.top - b.top);
};

/** 收集块内部的合法切割点：文字行底、代码行底、表格行底 */
const collectInnerCuts = (unit: BlockUnit, origin: number): number[] => {
  const element = unit.element;
  const table =
    element.tagName === "TABLE"
      ? element
      : element.classList.contains("table-container")
        ? element.querySelector("table")
        : null;

  if (table) {
    const cuts = new Set<number>();
    table.querySelectorAll("tr").forEach((row) => {
      const rect = row.getBoundingClientRect();
      if (rect.height > 0) cuts.add(rect.bottom - origin);
    });
    return [...cuts]
      .filter((pos) => pos > unit.top + 0.5 && pos < unit.bottom - 0.5)
      .sort((a, b) => a - b);
  }

  if (element.tagName === "IMG" || element.tagName === "SVG") return [];

  // 图片、公式等原子盒内部不允许作为切口
  const atomicRects = Array.from(
    element.querySelectorAll("img, svg, .katex, .katex-display"),
  )
    .map((node) => {
      const rect = node.getBoundingClientRect();
      return { top: rect.top - origin, bottom: rect.bottom - origin };
    })
    .filter((rect) => rect.bottom > rect.top);

  const cuts = new Set<number>();
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode();
  while (node) {
    const text = node.textContent ?? "";
    if (text.trim() && !node.parentElement?.closest(".katex")) {
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const rect of range.getClientRects()) {
        if (rect.height > 0) {
          // 同一行的多个 inline 片段 bottom 相同，取整避免浮点重复
          cuts.add(Math.round((rect.bottom - origin) * 10) / 10);
        }
      }
    }
    node = walker.nextNode();
  }

  return [...cuts]
    .filter((pos) => pos > unit.top + 0.5 && pos < unit.bottom - 0.5)
    .filter(
      (pos) =>
        !atomicRects.some(
          (rect) => pos > rect.top + 0.5 && pos < rect.bottom - 0.5,
        ),
    )
    .sort((a, b) => a - b);
};

/** 纯分页逻辑：按块边界尽量装满，单块过高时退到内部行边界 */
export const packSplitPages = (
  units: Array<{ top: number; bottom: number; heading?: boolean }>,
  maxHeight: number,
  innerCuts?: Map<number, number[]>,
): SplitPage[] => {
  const pages: SplitPage[] = [];
  let pageTop = 0;
  let index = 0;

  while (index < units.length) {
    const limit = pageTop + maxHeight;
    let last = -1;
    for (let cursor = index; cursor < units.length; cursor += 1) {
      if (units[cursor].bottom <= limit) last = cursor;
      else break;
    }

    if (last >= index) {
      let cut = units[last].bottom;
      let next = last + 1;
      // 标题孤零零留在页尾时，把它推到下一页
      if (
        units[last].heading &&
        last > index &&
        next < units.length &&
        units[last].top > pageTop
      ) {
        cut = units[last].top;
        next = last;
      }
      if (cut <= pageTop) {
        cut = units[last].bottom;
        next = last + 1;
      }
      pages.push({ top: pageTop, bottom: cut });
      pageTop = cut;
      index = next;
      continue;
    }

    const unit = units[index];
    const allCuts = (innerCuts?.get(index) ?? []).filter(
      (pos) => pos > pageTop + 1,
    );
    const fittingCuts = allCuts.filter((pos) => pos <= limit);
    // 行内没有正好落在页高内的切口时，取第一个略超页高的切口：比整块超页更接近目标
    const cut =
      fittingCuts[fittingCuts.length - 1] ?? allCuts.find((pos) => pos > limit);
    if (cut !== undefined) {
      pages.push({ top: pageTop, bottom: cut });
      pageTop = cut;
      continue;
    }

    pages.push({ top: pageTop, bottom: unit.bottom });
    pageTop = unit.bottom;
    index += 1;
  }

  return pages.filter((page) => page.bottom - page.top > 0.5);
};

/** 基于渲染后的 DOM 计算分页 */
export const computeSplitPages = (
  container: HTMLElement,
  maxHeight: number,
): SplitPage[] => {
  const units = collectUnits(container);
  if (units.length === 0) return [{ top: 0, bottom: container.scrollHeight }];
  const origin = container.getBoundingClientRect().top;
  const innerCuts = new Map<number, number[]>();
  units.forEach((unit, index) => {
    if (unit.bottom - unit.top > maxHeight) {
      innerCuts.set(index, collectInnerCuts(unit, origin));
    }
  });
  const pages = packSplitPages(units, maxHeight, innerCuts);

  // 底部 padding/margin 能放进最后一页时保留，避免长图底部被裁掉一截留白
  if (pages.length > 0) {
    const last = pages[pages.length - 1];
    const total = container.scrollHeight;
    const tail = total - last.bottom;
    if (tail > 0 && last.bottom - last.top + tail <= maxHeight * 1.1) {
      last.bottom = total;
    }
  }

  // 合并碎片页：优先并到下一页，其次上一页，避免出现几十像素的空白图
  let merged = true;
  while (merged) {
    merged = false;
    for (let index = 0; index < pages.length; index += 1) {
      const page = pages[index];
      if (page.bottom - page.top > maxHeight * 0.15) continue;

      const next = pages[index + 1];
      if (next && next.bottom - page.top <= maxHeight * 1.2) {
        next.top = page.top;
        pages.splice(index, 1);
        merged = true;
        break;
      }

      const previous = pages[index - 1];
      if (previous && page.bottom - previous.top <= maxHeight * 1.2) {
        previous.bottom = page.bottom;
        pages.splice(index, 1);
        merged = true;
        break;
      }
    }
  }

  return pages;
};
