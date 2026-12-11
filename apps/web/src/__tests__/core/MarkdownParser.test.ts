import { describe, it, expect } from "vitest";
import {
  basicTheme,
  clearGuideTheme,
  createMarkdownParser,
  morandiForestTheme,
  processHtml,
} from "@wemd/core";

describe("MarkdownParser", () => {
  const parser = createMarkdownParser();

  it("renders headers with span", () => {
    const input = "# Hello World";
    const output = parser.render(input);
    expect(output).toContain('<span class="content">Hello World</span>');
  });

  it("renders math blocks correctly", () => {
    const input = "$$E=mc^2$$";
    const output = parser.render(input);
    expect(output).toContain('class="block-equation"');
  });

  it("renders image flow", () => {
    const input = "<![img1](1.png),![img2](2.png)>";
    const output = parser.render(input);
    expect(output).toContain("imageflow-layer1");
    expect(output).toContain('<img alt="img1" src="1.png"');
    expect(output).toContain('<img alt="img2" src="2.png"');
  });

  it("renders container image-slider syntax and escapes attributes", () => {
    const input = [
      "::: image-slider",
      '![图"1"](https://example.com/1.png)',
      "![图2](https://example.com/2.png),",
      "",
      "![图3](https://example.com/3.png)",
      ":::",
    ].join("\n");
    const output = parser.render(input);
    expect(output).toContain("imageflow-layer1");
    expect(output).toContain('alt="图&quot;1&quot;"');
    expect(output).toContain('src="https://example.com/2.png"');
    expect(output).toContain('src="https://example.com/3.png"');
  });

  it("does not parse image flow exceeding limit or non-image html", () => {
    const eleven = Array.from(
      { length: 11 },
      (_, i) => `![i${i}](https://example.com/${i}.png)`,
    ).join(", ");
    expect(parser.render(`<${eleven}>`)).not.toContain("imageflow-layer1");
    expect(parser.render("<section>hello</section>")).not.toContain(
      "imageflow-layer1",
    );
  });

  it("inlines modern horizontal scroll styles for image flow in built-in themes", () => {
    const html = parser.render(
      "::: image-slider\n![图1](https://example.com/1.png)\n![图2](https://example.com/2.png)\n:::",
    );
    const inlined = processHtml(html, `${basicTheme}\n${clearGuideTheme}`);
    expect(inlined).toContain("overflow-x: auto");
    expect(inlined).toContain("scroll-snap-type: x mandatory");
    expect(inlined).toContain("margin-right: 0");
  });

  it("renders 2col, 3col, and hero image layout containers with padding placeholders", () => {
    const twoCol = parser.render(
      "::: image-2col\n![左图](1.png)\n![](2.png)\n![第三张](3.png)\n:::",
    );
    expect(twoCol).toContain("image-layout-2col");
    expect(twoCol).toContain("image-layout-cell-empty");
    expect(twoCol).toContain('<p class="image-layout-caption">左图</p>');
    expect(twoCol).not.toContain('<p class="image-layout-caption"></p>');

    const threeCol = parser.render(
      "::: image-3col\n![](1.png)\n![](2.png)\n![](3.png)\n![](4.png)\n:::",
    );
    expect(threeCol).toContain("image-layout-3col");
    expect(threeCol.match(/image-layout-cell-empty/g)?.length).toBe(2);

    const hero = parser.render(
      "::: image-hero\n![主图](1.png)\n![副图1](2.png)\n![副图2](3.png)\n:::",
    );
    expect(hero).toContain("image-layout-hero-lead");
    expect(hero).toContain("image-layout-cell-2");

    const inlinedTwoCol = processHtml(
      twoCol,
      `${basicTheme}\n${clearGuideTheme}`,
    );
    expect(inlinedTwoCol).toContain("justify-content: space-between");
    expect(inlinedTwoCol).toContain("width: 48.5%");
  });

  it("interrupts paragraphs without blank lines, supports list indentation, and emits source positions", () => {
    const parserWithPos = createMarkdownParser({ includeSourcePosition: true });
    const afterParagraph = [
      "前面是一段正文",
      "::: image-2col",
      "![图1](1.png)",
      "![图2](2.png)",
      ":::",
      "下一段正文",
      "::: image-slider",
      "![图3](3.png)",
      "![图4](4.png)",
      ":::",
    ].join("\n");
    const html = parserWithPos.render(afterParagraph);
    expect(html).toContain(
      '<section class="image-layout-grid image-layout-2col" data-wemd-source-start="1" data-wemd-source-end="5">',
    );
    expect(html).toContain(
      '<section class="imageflow-layer1" data-wemd-source-start="6" data-wemd-source-end="10">',
    );

    const inList = [
      "- ::: image-2col",
      "  ![图1](1.png)",
      "  ![图2](2.png)",
      "  :::",
    ].join("\n");
    expect(parser.render(inList)).toContain("image-layout-2col");
  });

  it("keeps unified basicTheme imageflow styles across themes without legacy overrides", () => {
    const html = parser.render(
      "::: image-slider\n![图1](https://example.com/1.png)\n![图2](https://example.com/2.png)\n:::",
    );
    const inlined = processHtml(html, `${basicTheme}\n${morandiForestTheme}`);
    expect(inlined).toContain("overflow-x: auto");
    expect(inlined).toContain("height: 172px");
    expect(inlined).not.toContain("max-height: 300px");
  });

  describe("underline", () => {
    it("renders underline with plus delimiters", () => {
      const input = "++下划线++";
      const output = parser.render(input);
      expect(output).toContain("<u>下划线</u>");
    });

    it("renders triple plus as literal plus with underline", () => {
      const input = "+++下划线++";
      const output = parser.render(input);
      expect(output).toContain("+<u>下划线</u>");
    });

    it("ignores underline with leading space", () => {
      const input = "++ 下划线++";
      const output = parser.render(input);
      expect(output).not.toContain("<u>");
    });

    it("ignores underline with trailing space", () => {
      const input = "++下划线 ++";
      const output = parser.render(input);
      expect(output).not.toContain("<u>");
    });

    it("renders underline nested in bold", () => {
      const input = "**++粗体下划线++**";
      const output = parser.render(input);
      expect(output).toContain("<strong>");
      expect(output).toContain("<u>");
    });

    it("renders multiple underlines in one line", () => {
      const input = "++第一个++ 和 ++第二个++";
      const output = parser.render(input);
      const matches = output.match(/<u>/g);
      expect(matches?.length).toBe(2);
    });
  });
});
