import { describe, expect, it } from "vitest";
import {
  applyJustifiedImageRows,
  computeJustifiedWidths,
} from "../../services/imageLayoutJustify";

describe("imageLayoutJustify 按宽高比等高分宽", () => {
  it("同比例两图平分 97% 宽度", () => {
    expect(computeJustifiedWidths([9 / 16, 9 / 16])).toEqual([
      "48.50%",
      "48.50%",
    ]);
  });

  it("16:9 横图与 9:16 竖图混排时按比例分宽使高度一致", () => {
    const [wWide, wTall] = computeJustifiedWidths([16 / 9, 9 / 16]);
    const wideNum = Number.parseFloat(wWide);
    const tallNum = Number.parseFloat(wTall);
    expect(wideNum + tallNum).toBeCloseTo(97, 1);
    // 宽 / 宽高比 = 等高（保留 2 位小数百分比带来的舍入误差 < 0.02）
    expect(wideNum / (16 / 9)).toBeCloseTo(tallNum / (9 / 16), 1);
  });

  it("三图混排（横 + 竖 + 方）按 96% 宽度精确等高", () => {
    const [w1, w2, w3] = computeJustifiedWidths([16 / 9, 9 / 16, 1]);
    const n1 = Number.parseFloat(w1);
    const n2 = Number.parseFloat(w2);
    const n3 = Number.parseFloat(w3);
    expect(n1 + n2 + n3).toBeCloseTo(96, 1);
    expect(n1 / (16 / 9)).toBeCloseTo(n2 / (9 / 16), 1);
    expect(n2 / (9 / 16)).toBeCloseTo(n3 / 1, 1);
  });

  it("满行写入内联宽度，带空占位格的末行保持默认宽度不变", () => {
    const container = document.createElement("div");
    container.innerHTML = `
      <section class="image-layout-row" id="full-row">
        <section class="image-layout-cell image-layout-cell-2"><img class="image-layout-img" src="a.png" /></section>
        <section class="image-layout-cell image-layout-cell-2"><img class="image-layout-img" src="b.png" /></section>
      </section>
      <section class="image-layout-row" id="partial-row">
        <section class="image-layout-cell image-layout-cell-2"><img class="image-layout-img" src="c.png" /></section>
        <section class="image-layout-cell image-layout-cell-2 image-layout-cell-empty"></section>
      </section>
    `;
    const cache = new Map<string, number>([
      ["a.png", 16 / 9],
      ["b.png", 9 / 16],
      ["c.png", 16 / 9],
    ]);

    applyJustifiedImageRows(container, cache);

    const fullCells = container.querySelectorAll<HTMLElement>(
      "#full-row .image-layout-cell",
    );
    expect(fullCells[0].style.width).toBe("73.69%");
    expect(fullCells[1].style.width).toBe("23.31%");

    const partialCells = container.querySelectorAll<HTMLElement>(
      "#partial-row .image-layout-cell",
    );
    expect(partialCells[0].style.width).toBe("");
  });
});
