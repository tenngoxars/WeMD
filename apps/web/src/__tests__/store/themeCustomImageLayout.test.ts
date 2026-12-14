import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  createMarkdownParser,
  processHtml,
  withImageLayoutFallbackCss,
} from "@wemd/core";
import { useThemeStore } from "../../store/themeStore";

vi.mock("react-hot-toast", () => ({
  default: { error: vi.fn(), success: vi.fn() },
}));

describe("自定义主题多图排版样式兜底", () => {
  const parser = createMarkdownParser();

  beforeEach(() => {
    useThemeStore.setState({
      themeId: "default",
      themeName: "默认主题",
      customCSS: "",
      customThemes: [],
      workspaceBackend: null,
      workspaceId: null,
      workspaceFileBroken: false,
    });
  });

  it("历史自定义 CSS 主题缺少 image-layout 规则时仍正常并排且不受全局 img/p 污染", () => {
    const legacyCss = `
      #wemd p { margin: 0 0 20px; text-align: left; text-indent: 2em; color: #111; }
      #wemd img { padding: 6px; border: 2px solid #fff; box-shadow: 0 8px 20px rgba(0,0,0,0.15); background: #fff; }
      #wemd .imageflow-layer2 { white-space: nowrap; overflow-x: scroll; }
      #wemd .imageflow-layer3 { display: inline-block; width: 80%; margin-right: 10px; }
    `;
    const theme = useThemeStore
      .getState()
      .createTheme("历史自定义主题", "css", legacyCss);

    const html = parser.render(
      [
        "::: image-2col",
        "![图注1](https://example.com/1.png)",
        "![图注2](https://example.com/2.png)",
        ":::",
        "",
        "::: image-3col",
        "![一](https://example.com/1.png)",
        "![二](https://example.com/2.png)",
        "![三](https://example.com/3.png)",
        ":::",
      ].join("\n"),
    );

    const css = useThemeStore.getState().getThemeCSS(theme.id);
    const inlined = processHtml(html, css, true, true);
    const container = document.createElement("div");
    container.innerHTML = inlined;

    const row = container.querySelector<HTMLElement>(".image-layout-row");
    expect(row?.style.display).toBe("flex");
    expect(row?.style.justifyContent).toBe("space-between");

    const cell2 = container.querySelector<HTMLElement>(".image-layout-cell-2");
    const cell3 = container.querySelector<HTMLElement>(".image-layout-cell-3");
    expect(cell2?.style.width).toBe("48.5%");
    expect(cell3?.style.width).toBe("32%");

    const img = container.querySelector<HTMLElement>(".image-layout-img");
    expect(img?.style.padding).toBe("0px");
    expect(img?.style.boxShadow).toBe("none");

    const caption = container.querySelector<HTMLElement>(
      ".image-layout-caption",
    );
    expect(caption?.style.textAlign).toBe("center");
    expect(caption?.style.textIndent).toBe("0");

    // 原始自定义 CSS 保持干净，不被污染
    expect(useThemeStore.getState().customThemes[0].css).toBe(legacyCss);
  });

  it("自定义 CSS 仅覆写部分 image-layout 规则时既保持并排又生效自定义覆写", () => {
    const partialOverrideCss = `
      #wemd p { color: #222; }
      #wemd .image-layout-caption { color: #ff0000; font-size: 13px; }
    `;
    const theme = useThemeStore
      .getState()
      .createTheme("部分覆写主题", "css", partialOverrideCss);

    const html = parser.render(
      "::: image-2col\n![自定义图注](1.png)\n![图2](2.png)\n:::",
    );
    const css = useThemeStore.getState().getThemeCSS(theme.id);
    const container = document.createElement("div");
    container.innerHTML = processHtml(html, css, true, true);

    const row = container.querySelector<HTMLElement>(".image-layout-row");
    expect(row?.style.display).toBe("flex");

    const caption = container.querySelector<HTMLElement>(
      ".image-layout-caption",
    );
    expect(caption?.style.color).toBe("rgb(255, 0, 0)");
    expect(caption?.style.fontSize).toBe("13px");
    expect(caption?.style.textAlign).toBe("center");
  });

  it("自定义 CSS 缺失 imageflow 时自动补齐横滑样式，已自带时不覆盖其自定义横滑样式", () => {
    const minimalTheme = useThemeStore
      .getState()
      .createTheme("极简主题", "css", "#wemd p { color: #333; }");
    const customSliderTheme = useThemeStore.getState().createTheme(
      "自带横滑主题",
      "css",
      `
        #wemd .imageflow-layer2 { white-space: nowrap; overflow-x: scroll; }
        #wemd .imageflow-layer3 { display: inline-block; width: 80%; }
      `,
    );

    const sliderHtml = parser.render(
      "::: image-slider\n![图1](1.png)\n![图2](2.png)\n:::",
    );

    const minimalContainer = document.createElement("div");
    minimalContainer.innerHTML = processHtml(
      sliderHtml,
      useThemeStore.getState().getThemeCSS(minimalTheme.id),
      true,
      true,
    );
    expect(
      minimalContainer.querySelector<HTMLElement>(".imageflow-layer2")?.style
        .overflowX,
    ).toBe("auto");

    const customContainer = document.createElement("div");
    customContainer.innerHTML = processHtml(
      sliderHtml,
      useThemeStore.getState().getThemeCSS(customSliderTheme.id),
      true,
      true,
    );
    expect(
      customContainer.querySelector<HTMLElement>(".imageflow-layer3")?.style
        .width,
    ).toBe("80%");
    expect(
      customContainer.querySelector<HTMLElement>(".imageflow-img")?.style
        .height,
    ).toBe("");
  });

  it("深色模式下自定义主题同样保留多图并排布局", () => {
    const theme = useThemeStore
      .getState()
      .createTheme("极简暗色验证", "css", "#wemd p { color: #222; }");
    const darkCss = useThemeStore.getState().getThemeCSS(theme.id, true);
    expect(darkCss).toContain(".image-layout-row");
    expect(darkCss).toContain("display: flex");
  });

  it("保留前导 @charset / @import 顺序、忽略注释中的 .imageflow-layer2 且调用幂等", () => {
    const withAtRules = [
      '@charset "UTF-8";',
      '@import url("https://example.com/font.css?a=1;b=2");',
      "/* 注释掉的旧横滑: #wemd .imageflow-layer2 { overflow-x: scroll; } */",
      "#wemd img { background: #fff; box-shadow: 0 4px 12px rgba(0,0,0,0.2); }",
    ].join("\n");

    const resolved = withImageLayoutFallbackCss(withAtRules);
    expect(resolved.startsWith('@charset "UTF-8";')).toBe(true);
    expect(resolved.indexOf("@import")).toBeLessThan(
      resolved.indexOf("#wemd .image-layout-row"),
    );
    expect(resolved).toContain("#wemd .imageflow-layer2");
    expect(resolved).toContain("box-shadow: none;");
    // 幂等性：重复调用不重复拼接
    expect(withImageLayoutFallbackCss(resolved)).toBe(resolved);
  });
});
