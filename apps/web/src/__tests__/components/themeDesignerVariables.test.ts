import { describe, expect, it } from "vitest";
import {
  defaultVariables,
  normalizeDesignerVariables,
} from "../../components/Theme/ThemeDesigner/defaults";
import { generateVariables } from "../../components/Theme/ThemeDesigner/generators/variables";
import { generateCSS } from "../../components/Theme/ThemeDesigner/generateCSS";
import {
  applyBrandColor,
  applyFontSizeScale,
  applyReadingDensity,
  applyTableAccented,
  buildVariablesFromSpec,
  inferReadingDensity,
  tintHexOnWhite,
} from "../../components/Theme/ThemeDesigner/themeModel";

describe("theme designer variables, semantic model & CSS generator", () => {
  it("keeps page padding on #wemd root for live preview", () => {
    const css = generateVariables(defaultVariables, "PingFang SC, sans-serif");

    expect(css).toContain("--wemd-page-padding: 8px;");
    expect(css).toContain("padding: 0 var(--wemd-page-padding);");
    expect(css).not.toContain("#wemd > *");
  });

  it("所有预设（含 corner-frame / bracket / quotation-marks）均不输出微信会删除的 position 属性", () => {
    const vars = normalizeDesignerVariables({
      quotePreset: "corner-frame",
      h1: { ...defaultVariables.h1, preset: "bracket" },
      h2: { ...defaultVariables.h2, preset: "badge-bar" },
      h3: { ...defaultVariables.h3, preset: "underline-accent" },
    });
    const css = generateCSS(vars);

    expect(css).not.toMatch(/(?:^|[;{\s])position\s*:/i);
    expect(css).toContain("background-image:");
    expect(css).toContain("background-position: top left");
  });

  it("支持 calloutStyle、pageBackground、customCss 混合追加层以及公式/任务列表/表格容器基础规则", () => {
    const vars = normalizeDesignerVariables({
      calloutStyle: "primary",
      pageBackground: "#FDFBF7",
      customCss: "#wemd h1 .content { text-transform: uppercase; }",
    });
    const css = generateCSS(vars);

    expect(css).toContain("--wemd-page-background: #FDFBF7;");
    expect(css).toContain("background-color: var(--wemd-page-background);");
    expect(css).toContain("border-left: 4px solid var(--wemd-primary-color);");
    expect(css).toContain("#wemd .task-list-item");
    expect(css).toContain("#wemd .block-equation");
    expect(css).toContain("#wemd .table-container");
    expect(css).toContain("/* 自定义覆盖样式 */");
    expect(css).toContain("#wemd h1 .content { text-transform: uppercase; }");
  });

  it("转义脚注标题中的引号与换行符，防止破坏生成的 CSS", () => {
    const vars = normalizeDesignerVariables({
      footnoteHeader: '参考"资料"\n说明',
    });
    const css = generateCSS(vars);
    expect(css).toContain('content: "参考\\"资料\\"说明";');
  });

  it("切换主题色同步更新已跟随主色的表头文字与短线分割线", () => {
    let vars = applyTableAccented(
      buildVariablesFromSpec({ primaryColor: "#2563EB", hrStyle: "pill" }),
      true,
    );
    expect(vars.hrHeight).toBe(3);
    vars = applyBrandColor(vars, "#B83B2A");
    expect(vars.tableHeaderColor).toBe("#B83B2A");
    expect(vars.hrColor).toBe(tintHexOnWhite("#B83B2A", 0.45));
  });

  it("语义决策联动正确派生字号阶梯、阅读呼吸感与主色色板，且兼容老主题字段", () => {
    // 老主题含独立旧字段（如 quotePaddingX / italicColor）
    const legacy = normalizeDesignerVariables({
      primaryColor: "#07C160",
      quotePaddingX: 24,
      italicColor: "#7C3AED",
    });

    const recolored = applyBrandColor(legacy, "#B83B2A");
    expect(recolored.primaryColor).toBe("#B83B2A");
    expect(recolored.quoteBorderColor).toBe("#B83B2A");
    expect(recolored.linkColor).toBe("#B83B2A");
    // 未触碰的老字段原样保留
    expect(recolored.quotePaddingX).toBe(24);
    expect(recolored.italicColor).toBe("#7C3AED");

    const scaled = applyFontSizeScale(recolored, "17px");
    expect(scaled.h1.fontSize).toBeGreaterThan(scaled.h2.fontSize);
    expect(scaled.h2.fontSize).toBeGreaterThan(scaled.h3.fontSize);

    const spacious = applyReadingDensity(scaled, "spacious");
    expect(inferReadingDensity(spacious)).toBe("spacious");
    expect(spacious.paragraphMargin).toBeGreaterThan(16);

    const fromSpec = buildVariablesFromSpec({
      primaryColor: "#2563EB",
      pageBackground: "#FDFBF7",
      density: "compact",
      tableAccented: true,
    });
    expect(fromSpec.pagePadding).toBe(14);
    expect(fromSpec.tableHeaderColor).toBe("#2563EB");
  });

  it("正文字重默认为 400，旧主题缺失或非法值回退 400 并输出 --wemd-font-weight 及正文选择器", () => {
    expect(defaultVariables.fontWeight).toBe("400");
    expect(normalizeDesignerVariables({}).fontWeight).toBe("400");
    expect(
      normalizeDesignerVariables({
        fontWeight: "900" as unknown as "400",
      }).fontWeight,
    ).toBe("400");
    expect(
      normalizeDesignerVariables({
        fontWeight: "300",
      }).fontWeight,
    ).toBe("300");

    const css = generateCSS(normalizeDesignerVariables({ fontWeight: "300" }));
    expect(css).toContain("--wemd-font-weight: 300;");
    expect(css).toMatch(
      /#wemd\s*\{[\s\S]*font-weight:\s*var\(--wemd-font-weight\);/,
    );
    expect(css).toMatch(
      /#wemd p\s*\{[\s\S]*font-weight:\s*var\(--wemd-font-weight\);/,
    );
    expect(css).toMatch(
      /#wemd li\s*\{[\s\S]*font-weight:\s*var\(--wemd-font-weight\);/,
    );
    expect(css).toMatch(
      /#wemd li section\s*\{\s*font-weight:\s*var\(--wemd-font-weight\);\s*\}/,
    );
    expect(css).toMatch(
      /#wemd blockquote p,[\s\S]*#wemd \.multiquote-3 p\s*\{[\s\S]*font-weight:\s*var\(--wemd-font-weight\);/,
    );
    expect(css).toMatch(
      /#wemd td\s*\{\s*font-weight:\s*var\(--wemd-font-weight\);\s*\}/,
    );
    // 不覆盖加粗与表头
    expect(css).toMatch(/#wemd strong\s*\{[\s\S]*font-weight:\s*bold;/);
    expect(css).toMatch(/#wemd th\s*\{[\s\S]*font-weight:\s*bold;/);
  });
});
