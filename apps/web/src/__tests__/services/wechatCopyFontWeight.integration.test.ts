import { describe, expect, it } from "vitest";
import { basicTheme, createMarkdownParser, processHtml } from "@wemd/core";
import { normalizeDesignerVariables } from "../../components/Theme/ThemeDesigner/defaults";
import { generateCSS } from "../../components/Theme/ThemeDesigner/generateCSS";
import { expandCSSVariables } from "../../services/cssVariableExpander";
import { resolveInlineStyleVariablesForCopy } from "../../services/inlineStyleVarResolver";
import { normalizeCopyContainer } from "../../services/wechatCopyService";

const SAMPLE_MARKDOWN = [
  "# 一级标题",
  "",
  "## 二级标题",
  "",
  "普通正文段落，包含**加粗强调**。",
  "",
  "- 列表项正文，包含**列表加粗**",
  "",
  "> 一级引用正文",
  ">",
  ">> 二级引用正文",
  "",
  "| 表头列 | 数值 |",
  "| --- | --- |",
  "| 单元格正文 | 42 |",
].join("\n");

function runWechatCopyPipeline(css: string) {
  const parser = createMarkdownParser();
  const rawHtml = parser.render(SAMPLE_MARKDOWN);
  const expandedCss = expandCSSVariables(css);
  const styledHtml = processHtml(rawHtml, expandedCss, true, true);
  const resolvedHtml = resolveInlineStyleVariablesForCopy(styledHtml);
  const container = document.createElement("div");
  container.innerHTML = resolvedHtml;
  normalizeCopyContainer(container);
  return { container, resolvedHtml };
}

describe("wechat copy body font-weight integration", () => {
  it.each(["300", "400", "500"] as const)(
    "将正文字重 %s 展开并内联到正文块级节点，同时保留标题、加粗与表头粗体",
    (weight) => {
      const css = generateCSS(
        normalizeDesignerVariables({ fontWeight: weight }),
      );
      const { container, resolvedHtml } = runWechatCopyPipeline(css);

      expect(resolvedHtml).not.toContain("var(--wemd-font-weight)");
      expect(resolvedHtml).not.toContain("--wemd-font-weight:");

      // 正文段落（首个 p）
      const bodyParagraph = Array.from(container.querySelectorAll("p")).find(
        (el) => el.textContent?.includes("普通正文段落"),
      ) as HTMLElement | undefined;
      expect(bodyParagraph?.style.fontWeight).toBe(weight);

      // 列表项与其包裹的 section
      const listItem = container.querySelector("li") as HTMLElement | null;
      const listSection = container.querySelector(
        "li > section",
      ) as HTMLElement | null;
      expect(listItem?.style.fontWeight).toBe(weight);
      expect(listSection?.style.fontWeight).toBe(weight);

      // 引用段落（blockquote 已在 normalizeCopyContainer 中转为 section）
      const quoteParagraphs = Array.from(
        container.querySelectorAll<HTMLElement>(
          ".multiquote-1 p, .multiquote-2 p",
        ),
      );
      expect(quoteParagraphs.length).toBeGreaterThanOrEqual(2);
      quoteParagraphs.forEach((p) => {
        expect(p.style.fontWeight).toBe(weight);
      });

      // 表格单元格遵循正文字重，表头维持 bold
      const td = container.querySelector("td") as HTMLElement | null;
      const th = container.querySelector("th") as HTMLElement | null;
      expect(td?.style.fontWeight).toBe(weight);
      expect(th?.style.fontWeight).toBe("bold");

      // strong 与标题保持粗体，不被正文字重覆盖
      const strongs = Array.from(
        container.querySelectorAll<HTMLElement>("strong"),
      );
      expect(strongs.length).toBeGreaterThanOrEqual(2);
      strongs.forEach((el) => {
        expect(el.style.fontWeight).toBe("bold");
      });

      const h1Content = container.querySelector(
        "h1 .content",
      ) as HTMLElement | null;
      const h2Content = container.querySelector(
        "h2 .content",
      ) as HTMLElement | null;
      expect(h1Content?.style.fontWeight).toBe("bold");
      expect(h2Content?.style.fontWeight).toBe("bold");
    },
  );

  it("在叠加 basicTheme 时仍覆盖 li section 默认 500 字重", () => {
    const visualCss = generateCSS(
      normalizeDesignerVariables({ fontWeight: "300" }),
    );
    const { container } = runWechatCopyPipeline(`${basicTheme}\n${visualCss}`);

    const listSection = container.querySelector(
      "li > section",
    ) as HTMLElement | null;
    expect(listSection?.style.fontWeight).toBe("300");
  });
});
