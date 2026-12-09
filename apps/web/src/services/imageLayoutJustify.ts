/**
 * 多图并排行（image-2col / image-3col / image-hero 下排）按原图宽高比等高分宽（Justified Row）。
 * 保证不同比例混排时零裁切、零灰边、严格等高，同比例图片则自动等宽铺满。
 * 宽度以静态百分比写回内联 style，复制进微信公众号后无需 JS 即可永久还原。
 */

const MIN_CLAMPED_RATIO = 0.35;
const MAX_CLAMPED_RATIO = 3.2;
const GAP_BY_COLS: Record<number, number> = {
  2: 3, // 两列总缝隙 3%，可用宽度 97%
  3: 4, // 三列总缝隙 4%（两道各 2%），可用宽度 96%
};

// 会话内记住已加载图片的真实宽高比，复制离屏渲染时可直接命中，避免重复等待网络
const imageRatioCache = new Map<string, number>();

function clampRatio(ratio: number): number {
  return Math.min(MAX_CLAMPED_RATIO, Math.max(MIN_CLAMPED_RATIO, ratio));
}

export function computeJustifiedWidths(
  ratios: number[],
  totalGapPercent?: number,
): string[] {
  if (ratios.length < 2) return [];
  const gap = totalGapPercent ?? GAP_BY_COLS[ratios.length] ?? 3;
  const available = Math.max(10, 100 - gap);
  const clamped = ratios.map(clampRatio);
  const sum = clamped.reduce((acc, r) => acc + r, 0);
  if (!Number.isFinite(sum) || sum <= 0) return [];

  return clamped.map((r) => `${((available * r) / sum).toFixed(2)}%`);
}

function readImageRatio(
  img: HTMLImageElement,
  extraCache?: Map<string, number>,
): number | null {
  if (img.naturalWidth > 0 && img.naturalHeight > 0) {
    const ratio = img.naturalWidth / img.naturalHeight;
    const key = img.getAttribute("src") || img.src;
    if (key) imageRatioCache.set(key, ratio);
    return ratio;
  }
  const key = img.getAttribute("src") || img.src;
  if (!key) return null;
  return extraCache?.get(key) ?? imageRatioCache.get(key) ?? null;
}

function collectLoadedDocumentRatios(): Map<string, number> {
  const map = new Map<string, number>();
  if (typeof document === "undefined") return map;
  document.querySelectorAll<HTMLImageElement>("img").forEach((img) => {
    if (img.naturalWidth > 0 && img.naturalHeight > 0) {
      const ratio = img.naturalWidth / img.naturalHeight;
      const attrSrc = img.getAttribute("src");
      if (attrSrc) map.set(attrSrc, ratio);
      if (img.src) map.set(img.src, ratio);
    }
  });
  return map;
}

function justifyRow(
  row: HTMLElement,
  extraCache?: Map<string, number>,
): boolean {
  const allCells = Array.from(row.children).filter((el): el is HTMLElement =>
    el.classList.contains("image-layout-cell"),
  );
  // 末行带空占位格时（如 3 张图按 2 列排的第 2 行）保留原默认列宽，避免单张孤图撑满整行
  if (
    allCells.length < 2 ||
    allCells.some((c) => c.classList.contains("image-layout-cell-empty"))
  ) {
    return true;
  }

  const ratios: number[] = [];
  for (const cell of allCells) {
    const img = cell.querySelector<HTMLImageElement>("img.image-layout-img");
    if (!img) return false;
    const ratio = readImageRatio(img, extraCache);
    if (!ratio) return false;
    ratios.push(ratio);
  }

  const widths = computeJustifiedWidths(ratios);
  if (widths.length !== allCells.length) return false;

  allCells.forEach((cell, idx) => {
    cell.style.width = widths[idx];
  });
  return true;
}

export function applyJustifiedImageRows(
  container: HTMLElement,
  extraCache?: Map<string, number>,
): void {
  const rows = container.querySelectorAll<HTMLElement>(".image-layout-row");
  rows.forEach((row) => {
    justifyRow(row, extraCache);
  });
}

export function justifyImageRowsForPreview(container: HTMLElement): () => void {
  const rows = Array.from(
    container.querySelectorAll<HTMLElement>(".image-layout-row"),
  );
  if (rows.length === 0) return () => undefined;

  const cleanups: (() => void)[] = [];
  for (const row of rows) {
    if (justifyRow(row)) continue;

    const imgs = Array.from(
      row.querySelectorAll<HTMLImageElement>("img.image-layout-img"),
    );
    const onLoad = () => {
      justifyRow(row);
    };
    for (const img of imgs) {
      if (!img.complete || img.naturalWidth === 0) {
        img.addEventListener("load", onLoad, { once: true });
        cleanups.push(() => img.removeEventListener("load", onLoad));
      }
    }
  }

  return () => {
    cleanups.forEach((fn) => fn());
  };
}

export async function justifyImageRowsForExport(
  container: HTMLElement,
  timeoutMs = 2000,
): Promise<void> {
  const rows = Array.from(
    container.querySelectorAll<HTMLElement>(".image-layout-row"),
  );
  if (rows.length === 0) return;

  const docCache = collectLoadedDocumentRatios();
  const pendingRows = rows.filter((row) => !justifyRow(row, docCache));
  if (pendingRows.length === 0) return;

  const pendingImgs: HTMLImageElement[] = [];
  for (const row of pendingRows) {
    row
      .querySelectorAll<HTMLImageElement>("img.image-layout-img")
      .forEach((img) => {
        if (img.naturalWidth === 0 && typeof img.decode === "function") {
          pendingImgs.push(img);
        }
      });
  }

  if (pendingImgs.length > 0) {
    await Promise.race([
      Promise.all(
        pendingImgs.map((img) => img.decode().catch(() => undefined)),
      ),
      new Promise<void>((resolve) => setTimeout(resolve, timeoutMs)),
    ]);
  }

  pendingRows.forEach((row) => {
    justifyRow(row, docCache);
  });
}
