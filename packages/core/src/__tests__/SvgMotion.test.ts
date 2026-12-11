import { describe, expect, it } from "vitest";
import {
  basicTheme,
  clearGuideTheme,
  createMarkdownParser,
  formatMarkdown,
  processHtml,
} from "../index";

function assertWechatSpecCompliant(html: string) {
  expect(html).not.toMatch(/\sid\s*=/i);
  expect(html).not.toMatch(/url\(\s*['"]?#/i);
  expect(html).not.toMatch(/<foreignObject\b/i);
  expect(html).not.toMatch(/<(script|style)\b/i);
  expect(html).toContain('data-mode="svg"');
  expect(html).toContain('begin="click"');

  const styleValues = [...html.matchAll(/\sstyle="([^"]*)"/gi)].map(
    (m) => m[1],
  );
  for (const s of styleValues) {
    expect(s).not.toMatch(/(?:^|;)\s*position\s*:/i);
    expect(s).not.toMatch(/!important/i);
  }
}

describe("SVG 互动动效（click-expand / click-switch / click-flip）", () => {
  const parser = createMarkdownParser({
    includeSourcePosition: true,
    svgAccentColor: "#2563EB",
  });

  it("支持纯图片与文字两种点击展开模式，且不产生 !important", () => {
    const imgMd = [
      "::: click-expand 40% 快 无提示 无圆角",
      "![长图](https://img.wemd.app/example.jpg)",
      ":::",
    ].join("\n");
    const imgHtml = parser.render(imgMd);
    assertWechatSpecCompliant(imgHtml);
    expect(imgHtml).toContain('data-ignore-width="1"');
    expect(imgHtml).toContain('values="40.00%;100%"');
    expect(imgHtml).toContain('dur="0.35s"');
    expect(imgHtml).toContain("border-radius: 0");
    expect(imgHtml).not.toContain('data-wemd-motion-role="hint"');
    expect(imgHtml).not.toContain("点击展开");

    const textMd = [
      "紧接正文",
      "::: click-expand 点击查看详情 | 深度解析",
      "第一段隐藏正文",
      "",
      "第二段隐藏正文",
      ":::",
    ].join("\n");
    const textHtml = parser.render(textMd);
    assertWechatSpecCompliant(textHtml);
    expect(textHtml).toContain("点击查看详情");
    expect(textHtml).toContain("深度解析");
    expect(textHtml).toContain('data-wemd-source-start="1"');
    expect(textHtml).toContain('data-wemd-source-end="6"');
    expect(textHtml).toContain("#2563eb");
  });

  it("支持左滑切入与淡入淡出两种点击切换模式", () => {
    const slideMd = [
      "::: click-switch 左滑 循环 圆点",
      "![图1](https://img.wemd.app/example.jpg)",
      "![图2](https://wemd.app/og-image.png)",
      ":::",
    ].join("\n");
    const slideHtml = parser.render(slideMd);
    assertWechatSpecCompliant(slideHtml);
    expect(slideHtml).toContain("display: flex");
    expect(slideHtml).toContain('values="100%;0%"');
    expect(slideHtml).toContain('data-ignore-width="1"');

    const fadeMd = [
      "::: click-switch 淡入 单次 页码",
      "![优化前](https://img.wemd.app/example.jpg)",
      "![优化后](https://wemd.app/og-image.png)",
      ":::",
    ].join("\n");
    const fadeHtml = parser.render(fadeMd);
    assertWechatSpecCompliant(fadeHtml);
    expect(fadeHtml).toContain("transform: rotateZ(0deg)");
    expect(fadeHtml).toContain('attributeName="opacity"');
    expect(fadeHtml).toContain("1/2 · 优化前");
  });

  it("支持双列翻卡（上浮/左滑/淡出）与互动问答（判对错/中性投票）各自独立动效", () => {
    const cardsMd = [
      "::: click-flip 左滑",
      "- 正面一 | 背面标题一 | 详细说明一",
      "- 正面二 |  | 无标题自定义角标 | 亮点",
      ":::",
    ].join("\n");
    const cardsHtml = parser.render(cardsMd);
    assertWechatSpecCompliant(cardsHtml);
    expect(cardsHtml).toContain('to="-36 0"');
    expect(cardsHtml).toContain("背面标题一");
    expect(cardsHtml).toContain("无标题自定义角标");
    expect(cardsHtml).toContain(">01<");
    expect(cardsHtml).toContain(">亮点<");
    expect(cardsHtml).not.toContain("答案 01");

    const quizMd = [
      "::: click-quiz 干脆 下面哪项正确？",
      "- [ ] 选项 A | 再想想",
      "- [x] 选项 B | 答对了",
      ":::",
    ].join("\n");
    const quizHtml = parser.render(quizMd);
    assertWechatSpecCompliant(quizHtml);
    expect(quizHtml).not.toContain("<animateTransform");
    expect(quizHtml).toContain('dur="0.12s"');
    expect(quizHtml).toContain("下面哪项正确？");
    expect(quizHtml).toContain("答对了");
    expect(quizHtml).toContain("✓");
    expect(quizHtml).toContain("×");

    const pollMd = [
      "::: click-quiz 选 柔和 还是 干脆 ？",
      "- [ ] 极简纯白 | 已选极简纯白",
      "- [ ] 深邃暗黑 | 已选深邃暗黑",
      ":::",
    ].join("\n");
    const pollHtml = parser.render(pollMd);
    assertWechatSpecCompliant(pollHtml);
    expect(pollHtml).toContain("选 柔和 还是 干脆 ？");
    expect(pollHtml).toContain('dur="0.28s"');
    expect(pollHtml).toContain("轻点选择");
    expect(pollHtml).not.toContain("互动问答");
    expect(pollHtml).not.toContain("×");
  });

  it("经 processHtml / juice 内联后仍完整保留 SVG 驼峰属性与零样式污染", () => {
    const md = [
      "# 标题",
      "",
      "::: click-flip 轻抬",
      "- 封面 | 答案 | 内容",
      ":::",
    ].join("\n");
    const raw = parser.render(md);
    const inlined = processHtml(
      raw,
      `${basicTheme}\n${clearGuideTheme}`,
      true,
      true,
    );
    expect(inlined).toContain('viewBox="0 0 680');
    expect(inlined).toContain('attributeName="opacity"');
    expect(inlined).toContain('keySplines="0.22 1 0.36 1"');
    expect(inlined).toContain('calcMode="spline"');
    expect(inlined).toContain("<animateTransform");
  });

  it("MarkdownFormatter 整块保护动效语法且过滤危险 javascript: 链接", () => {
    const md = [
      "前面正文React",
      "::: click-switch 左滑 循环",
      "![图1](https://img.wemd.app/1.png)",
      "![图2](https://img.wemd.app/2.png)",
      ":::",
    ].join("\n");
    const formatted = formatMarkdown(md, {
      whitespace: true,
      pangu: true,
      fullwidthPunctuation: true,
      cornerQuotes: true,
    });
    expect(formatted).toBe(md.replace("前面正文React", "前面正文 React"));

    const xssMd = [
      "::: click-expand",
      "![坏图](javascript:alert(1))",
      ":::",
    ].join("\n");
    const xssHtml = parser.render(xssMd);
    expect(xssHtml).not.toContain("javascript:");
  });

  it("左滑模式所有帧保持纯图无角标，且超长标题/连续 URL/问答文案自动折行", () => {
    const slideHtml = parser.render(
      "::: click-switch 左滑 单次 圆点\n![图1](https://img.wemd.app/1.jpg)\n![图2](https://img.wemd.app/2.jpg)\n:::",
    );
    expect(slideHtml).not.toContain("<circle");

    const longExpandHtml = parser.render(
      [
        "::: click-expand 这是一个超过二十个字的超级长展开卡片标题用来测试自动折行",
        "https://img.wemd.app/very-long-continuous-url-segment-without-spaces-abcdefghijklmnopqrstuvwxyz",
        ":::",
      ].join("\n"),
    );
    expect(longExpandHtml).toContain('data-wemd-motion-role="hint"');
    // 标题与超长连续 URL 均被折成多行 tspan
    expect(
      (longExpandHtml.match(/<tspan /g) || []).length,
    ).toBeGreaterThanOrEqual(4);

    const longQuizHtml = parser.render(
      [
        "::: click-flip 测试长选项折行",
        "- [ ] 这是一个超过二十五个字的非常长的选项文案用于验证不会溢出卡片右侧边界 | 这是一段非常长的点击反馈说明文字同样需要自动折行防止被裁切",
        "- [x] 简短正确项 | 答对了",
        ":::",
      ].join("\n"),
    );
    expect(
      (longQuizHtml.match(/<tspan /g) || []).length,
    ).toBeGreaterThanOrEqual(5);
  });
});
