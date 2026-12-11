import { describe, expect, it } from "vitest";
import {
  basicTheme,
  createMarkdownParser,
  customDefaultTheme,
  luxuryGoldTheme,
  sunsetFilmTheme,
} from "@wemd/core";
import { resolveThemeAccentColor } from "../../utils/themeAccentColor";
import { expandSvgMotionsForLongImage } from "../../services/svgMotionExport";
import { normalizeCopyContainer } from "../../services/wechatCopyNormalizer";
import {
  serializeExpandMarkdown,
  serializeFlipMarkdown,
  serializeQuizMarkdown,
  serializeSwitchMarkdown,
} from "../../components/Editor/svgMotionMarkdown";

describe("SVG 互动动效 Web 侧管线（主题色 / 微信规范化 / 长图退化 / 表单序列化）", () => {
  it("resolveThemeAccentColor 优先读取设计器主色并能从主题 CSS 提取", () => {
    expect(
      resolveThemeAccentColor("", { primaryColor: "#1D4ED8" } as never),
    ).toBe("#1D4ED8");
    expect(resolveThemeAccentColor("#wemd { --wemd-primary: #739072; }")).toBe(
      "#739072",
    );
    expect(
      resolveThemeAccentColor("#wemd { --wemd-primary-color: #B45309; }"),
    ).toBe("#B45309");
    expect(
      resolveThemeAccentColor(
        "#wemd blockquote { border-left: 4px solid #D97706; }",
      ),
    ).toBe("#D97706");
    expect(resolveThemeAccentColor("#wemd p { color: #333333; }")).toBe(
      "#07C160",
    );
    // basicTheme + 主题 CSS 拼接时，必须按层叠顺序命中后置主题而非 basicTheme 的蓝色链接
    expect(
      resolveThemeAccentColor(`${basicTheme}\n${customDefaultTheme}`),
    ).toBe("#047857");
    expect(resolveThemeAccentColor(`${basicTheme}\n${sunsetFilmTheme}`)).toBe(
      "#B33D25",
    );
    expect(resolveThemeAccentColor(`${basicTheme}\n${luxuryGoldTheme}`)).toBe(
      "#9E8045",
    );
  });

  it("normalizeCopyContainer 对含互动 SVG 的文章启用精确 HTML 传输并清理元属性", () => {
    const parser = createMarkdownParser();
    const html = parser.render(
      "::: click-expand\n![封面](https://img.wemd.app/a.jpg)\n![展开](https://img.wemd.app/b.jpg)\n:::",
    );
    const container = document.createElement("div");
    container.innerHTML = `<section id="wemd" style="padding: 0 16px;">${html}</section>`;

    const result = normalizeCopyContainer(container);
    expect(result.requiresExactHtmlTransport).toBe(true);
    expect(container.querySelector("[data-wemd-motion]")).toBeNull();
    expect(container.querySelector("[data-wemd-motion-role]")).toBeNull();
    const motionSec = container.querySelector<HTMLElement>('[data-mode="svg"]');
    expect(motionSec).not.toBeNull();
    expect(motionSec?.style.marginLeft).toBe("16px");
    expect(motionSec?.style.backgroundImage).not.toBe("none");
  });

  it("expandSvgMotionsForLongImage 将展开/切图/翻面优雅退化为完整静态内容", () => {
    const parser = createMarkdownParser();
    const md = [
      "::: click-expand",
      "![封面](https://img.wemd.app/a.jpg)",
      "![展开](https://img.wemd.app/b.jpg)",
      ":::",
      "",
      "::: click-switch 左滑 循环",
      "![图1](https://img.wemd.app/1.jpg)",
      "![图2](https://img.wemd.app/2.jpg)",
      ":::",
      "",
      "::: click-switch 淡入 单次",
      "![图1](https://img.wemd.app/f1.jpg)",
      "![图2](https://img.wemd.app/f2.jpg)",
      "![图3](https://img.wemd.app/f3.jpg)",
      ":::",
      "",
      "::: click-expand 文字标题",
      "展开后的文字正文",
      ":::",
      "",
      "::: click-flip",
      "- 问题 | 答案 | 说明",
      ":::",
    ].join("\n");

    const container = document.createElement("div");
    container.innerHTML = parser.render(md);

    expandSvgMotionsForLongImage(container);

    // 1. 展开与切图均转为标准 img，淡入 3 图按原始 0,1,2 顺序输出
    const imgs = Array.from(container.querySelectorAll("img")).map(
      (i) => i.src,
    );
    expect(imgs).toEqual([
      "https://img.wemd.app/a.jpg",
      "https://img.wemd.app/b.jpg",
      "https://img.wemd.app/1.jpg",
      "https://img.wemd.app/2.jpg",
      "https://img.wemd.app/f1.jpg",
      "https://img.wemd.app/f2.jpg",
      "https://img.wemd.app/f3.jpg",
    ]);
    // 2. 文字展开卡已移除提示胶囊，翻面封面已移除
    expect(
      container.querySelector('[data-wemd-motion-role="hint"]'),
    ).toBeNull();
    expect(
      container.querySelector('[data-wemd-motion-role="cover"]'),
    ).toBeNull();
  });

  it("可视化配置序列化出的 Markdown 可被解析器原样识别渲染", () => {
    const parser = createMarkdownParser();

    const expandMd = serializeExpandMarkdown({
      mode: "image",
      image1: "https://img.wemd.app/1.jpg",
      image2: "",
      revealRatio: 0.4,
      speed: "fast",
      showHint: false,
      borderless: true,
      tag: "",
      title: "",
      body: "",
    });
    expect(parser.render(expandMd)).toContain('data-wemd-motion="expand"');

    const defaultSwitchMd = serializeSwitchMarkdown({
      transition: "slide",
      cycles: 2,
      indicator: "dots",
      borderless: false,
      frames: [
        { alt: "图1", src: "https://img.wemd.app/1.jpg" },
        { alt: "图2", src: "https://img.wemd.app/2.jpg" },
      ],
    });
    expect(defaultSwitchMd).toContain("\n::: click-switch\n");
    expect(parser.render(defaultSwitchMd)).toContain(
      'data-wemd-motion="switch"',
    );

    const switchMd = serializeSwitchMarkdown({
      transition: "fade",
      cycles: 1,
      indicator: "counter",
      borderless: false,
      frames: [
        { alt: "前", src: "https://img.wemd.app/1.jpg" },
        { alt: "后", src: "https://img.wemd.app/2.jpg" },
      ],
    });
    expect(parser.render(switchMd)).toContain('data-wemd-motion="switch"');

    const defaultFlipMd = serializeFlipMarkdown({
      motion: "lift",
      cards: [{ front: "正面", backTitle: "标题", backBody: "说明" }],
    });
    expect(defaultFlipMd).toContain("\n::: click-flip\n");
    expect(parser.render(defaultFlipMd)).toContain('data-wemd-motion="flip"');

    const quizMd = serializeQuizMarkdown({
      speed: "snappy",
      graded: true,
      question: "测试题",
      options: [
        { label: "A", correct: false, feedback: "错" },
        { label: "B", correct: true, feedback: "对" },
      ],
    });
    expect(quizMd).toContain("::: click-quiz 干脆 测试题");
    expect(parser.render(quizMd)).toContain('data-wemd-motion="flip"');

    // 空翻卡或不足 2 个问答选项时自动兜底，保证仍能被解析为动效
    const fallbackQuizMd = serializeQuizMarkdown({
      speed: "smooth",
      graded: false,
      question: "兜底题",
      options: [{ label: "只剩一项", correct: true, feedback: "" }],
    });
    expect(parser.render(fallbackQuizMd)).toContain('data-wemd-motion="flip"');

    const fallbackCardsMd = serializeFlipMarkdown({
      motion: "slide",
      cards: [{ front: "", backTitle: "", backBody: "" }],
    });
    expect(parser.render(fallbackCardsMd)).toContain('data-wemd-motion="flip"');
  });
});
