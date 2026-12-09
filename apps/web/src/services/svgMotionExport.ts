/**
 * 长图导出时的 SVG 互动动效优雅退化：
 * - 点击展开：直接摊开完整内容（纯图片转为标准 img 交给 takeOutImages 处理跨域）
 * - 点击切换：按帧去重并展平为纵向多图，避免隐藏帧在长图里丢失
 * - 点击翻面：移除未翻开的封面遮罩，直接展示清晰的答案/结果态
 */

const extractBgUrl = (el: Element): string | null => {
  const style = el.getAttribute("style") || "";
  const match = /background-image\s*:\s*url\(\s*['"]?([^'")]+)['"]?\s*\)/i.exec(
    style,
  );
  return match ? match[1] : null;
};

const createExportImage = (src: string, radius: string): HTMLImageElement => {
  const img = document.createElement("img");
  img.src = src;
  img.alt = "";
  img.style.display = "block";
  img.style.width = "100%";
  img.style.height = "auto";
  if (radius && radius !== "0px" && radius !== "0") {
    img.style.borderRadius = radius;
  }
  return img;
};

export function expandSvgMotionsForLongImage(container: HTMLElement): void {
  const blocks = Array.from(
    container.querySelectorAll<HTMLElement>("[data-wemd-motion]"),
  );

  for (const block of blocks) {
    const kind = block.getAttribute("data-wemd-motion");
    const radius = block.style.borderRadius || "14px";

    if (kind === "expand") {
      block
        .querySelectorAll('[data-wemd-motion-role="propper"]')
        .forEach((node) => node.remove());
      block
        .querySelectorAll('[data-wemd-motion-role="hint"]')
        .forEach((node) => node.remove());

      const visual = block.querySelector<HTMLElement>(
        '[data-wemd-motion-role="visual"]',
      );
      if (visual) {
        const bgSvgs = Array.from(visual.querySelectorAll("svg")).filter(
          (svg) => extractBgUrl(svg) !== null,
        );
        if (bgSvgs.length > 0) {
          // 纯图片展开：替换为标准 img 栈，交给长图导出器的图片绘制管线
          const fragment = document.createDocumentFragment();
          bgSvgs.forEach((svg) => {
            const url = extractBgUrl(svg);
            if (!url) return;
            fragment.appendChild(createExportImage(url, "0"));
          });
          block.replaceChildren(fragment);
        } else {
          visual.style.height = "auto";
          visual.style.pointerEvents = "auto";
        }
      }
    } else if (kind === "switch") {
      // 淡入模式的叠加帧在 DOM 中按倒序排列，必须按原始帧号升序还原顺序
      const frameMap = new Map<number, string>();
      block.querySelectorAll("[data-wemd-motion-frame]").forEach((svg) => {
        const frameIdx = Number(svg.getAttribute("data-wemd-motion-frame"));
        if (!Number.isFinite(frameIdx) || frameMap.has(frameIdx)) return;
        const url = extractBgUrl(svg);
        if (!url) return;
        frameMap.set(frameIdx, url);
      });
      const urls = Array.from(frameMap.entries())
        .sort(([a], [b]) => a - b)
        .map(([, url]) => url);

      if (urls.length > 0) {
        const fragment = document.createDocumentFragment();
        urls.forEach((url, index) => {
          const img = createExportImage(url, radius);
          if (index < urls.length - 1) {
            img.style.marginBottom = "10px";
          }
          fragment.appendChild(img);
        });
        block.style.overflow = "visible";
        block.style.borderRadius = "0";
        block.replaceChildren(fragment);
      }
    } else if (kind === "flip") {
      block
        .querySelectorAll('[data-wemd-motion-role="cover"]')
        .forEach((cover) => cover.remove());
    }

    block.removeAttribute("data-wemd-motion");
  }
}
