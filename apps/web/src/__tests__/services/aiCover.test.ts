// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import {
  USER_IMAGE_PLACEHOLDER,
  USER_LOGO_PLACEHOLDER,
  buildCoverGenerateMessages,
  buildCoverRefineMessages,
  parseCoverSvgOutput,
} from "../../services/ai/aiCoverPrompt";
import { sanitizeAndHydrateCoverSvg } from "../../services/ai/aiCoverSvg";

describe("aiCoverPrompt", () => {
  it("从标准标签流式与完整输出中提取大图和小图 SVG", () => {
    const partial =
      '<large-svg><svg viewBox="0 0 1175 500"><rect width="1175" height="500"/></svg></large-svg><square-svg><svg';
    const parsedPartial = parseCoverSvgOutput(partial);
    expect(parsedPartial.largeSvg).toContain('viewBox="0 0 1175 500"');
    expect(parsedPartial.squareSvg).toBeNull();
    expect(parsedPartial.hasSquareStart).toBe(true);

    const full = `${partial} viewBox="0 0 500 500"><text>效率革命</text></svg></square-svg>`;
    const parsedFull = parseCoverSvgOutput(full);
    expect(parsedFull.squareSvg).toContain("效率革命");
  });

  it("在模型省略标签时按顺序兜底提取两段完整 SVG", () => {
    const raw =
      "```svg\n<svg><rect/></svg>\n```\n```svg\n<svg><circle/></svg>\n```";
    const parsed = parseCoverSvgOutput(raw);
    expect(parsed.largeSvg).toBe("<svg><rect/></svg>");
    expect(parsed.squareSvg).toBe("<svg><circle/></svg>");
  });

  it("生成提示词包含本地资源占位符与宽高比，但不泄露 base64", () => {
    const messages = buildCoverGenerateMessages({
      markdown: "# 测试文章\n\n正文内容",
      articleTitle: "测试文章",
      userNote: "浅米白杂志风",
      fontFamily: '"Noto Sans SC", sans-serif',
      fontLabel: "思源黑体",
      logo: { width: 1200, height: 300 },
      image: { width: 800, height: 1000 },
      imagePlacement: "side",
    });
    expect(messages).toHaveLength(2);
    expect(messages[1].content).toContain(USER_LOGO_PLACEHOLDER);
    expect(messages[1].content).toContain("4.00:1");
    expect(messages[1].content).toContain(USER_IMAGE_PLACEHOLDER);
    expect(messages[1].content).toContain("浅米白杂志风");
  });

  it("微调提示词携带当前双图与用户修改指令", () => {
    const messages = buildCoverRefineMessages({
      currentLargeSvg: "<svg><rect/></svg>",
      currentSquareSvg: "<svg><circle/></svg>",
      instruction: "换浅色底",
      fontFamily: "sans-serif",
    });
    expect(messages[1].content).toContain("换浅色底");
    expect(messages[1].content).toContain("<svg><rect/></svg>");
  });

  it("保留标签内部嵌套图标 <svg> 而不提前截断", () => {
    const raw =
      '<large-svg><svg viewBox="0 0 1175 500"><svg viewBox="0 0 24 24"><path d="M0 0"/></svg><text>完整标题</text></svg></large-svg>' +
      '<square-svg><svg viewBox="0 0 500 500"><text>核心词</text></svg></square-svg>';
    const parsed = parseCoverSvgOutput(raw);
    expect(parsed.largeSvg).toContain("完整标题");
    expect(parsed.squareSvg).toContain("核心词");
  });
});

describe("sanitizeAndHydrateCoverSvg", () => {
  it("剥离脚本、事件属性、foreignObject 与外链图片，且不跳过后续兄弟节点", () => {
    const dirty = `
      <svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)">
        <script>alert(1)</script>
        <foreignObject><div>bad</div></foreignObject>
        <image href="https://evil.example/x.png" width="100" height="100"/>
        <rect onclick="evil()" width="100" height="100" fill="#fff"/>
        <text>安全标题</text>
      </svg>
    `;
    const clean = sanitizeAndHydrateCoverSvg(dirty, {
      width: 1175,
      height: 500,
    });
    expect(clean).not.toContain("<script");
    expect(clean).not.toContain("foreignObject");
    expect(clean).not.toContain("evil.example");
    expect(clean).not.toContain("onload");
    expect(clean).not.toContain("onclick");
    expect(clean).toContain("安全标题");
    expect(clean).toContain('width="1175"');
  });

  it("替换本地 Logo / 配图占位符并内嵌字体 CSS", () => {
    const raw = `
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1175 500">
        <image href="${USER_LOGO_PLACEHOLDER}" width="120" height="32"/>
        <image href="${USER_IMAGE_PLACEHOLDER}" width="400" height="400"/>
      </svg>
    `;
    const hydrated = sanitizeAndHydrateCoverSvg(raw, {
      width: 1175,
      height: 500,
      logo: {
        dataUrl: "data:image/png;base64,QUFB",
        width: 120,
        height: 32,
        name: "logo.png",
      },
      image: {
        dataUrl: "data:image/jpeg;base64,QkJC",
        width: 400,
        height: 400,
        name: "photo.jpg",
      },
      fontEmbedCss:
        '@font-face{font-family:"TestFont";src:url(data:font/woff2;base64,Q0M=);}',
    });
    expect(hydrated).toContain("data:image/png;base64,QUFB");
    expect(hydrated).toContain("data:image/jpeg;base64,QkJC");
    expect(hydrated).toContain("TestFont");
  });

  it("自动修复裸 &、HTML 实体、缺 xmlns:xlink 与未闭合标签，同时保持安全清洗", () => {
    const raw = `
      <svg viewBox="0 0 1175 500">
        <image xlink:href="${USER_LOGO_PLACEHOLDER}" width="120" height="32"/>
        <text x="80" y="200">AI & 写作 &mdash; 效率&nbsp;升级</text>
        <rect x="0" y="0" width="100" height="100" fill="#000" onclick="alert(1)">
      </svg>
    `;
    const clean = sanitizeAndHydrateCoverSvg(raw, {
      width: 1175,
      height: 500,
      logo: {
        dataUrl: "data:image/png;base64,QUFB",
        width: 120,
        height: 32,
        name: "logo.png",
      },
    });
    expect(clean).toContain("AI &amp; 写作 — 效率");
    expect(clean).toContain("data:image/png;base64,QUFB");
    expect(clean).not.toContain("onclick");
    // HTML5 回退路径下只应有一个 xmlns 声明，不得重复导致 XML 解析报错
    expect(clean.match(/\bxmlns="/g)?.length).toBe(1);
  });

  it("拦截 XML 命名空间前缀脚本、自定义前缀外链与行内 style/协议相对 URL", () => {
    const dirty = `
      <svg xmlns="http://www.w3.org/2000/svg" xmlns:s="http://www.w3.org/2000/svg" xmlns:h="http://www.w3.org/1999/xhtml" xmlns:x="http://www.w3.org/1999/xlink">
        <s:script>alert(1)</s:script>
        <h:script>alert(2)</h:script>
        <s:foreignObject><h:div>bad</h:div></s:foreignObject>
        <s:style>.a { fill: url(//evil.example/x.svg); background: url(data:image/svg+xml,evil); }</s:style>
        <a x:href="https://evil.example/phish"><text>链接</text></a>
        <rect style="fill: url(https://evil.example/a.png); stroke: url(#grad1)" width="100" height="100"/>
        <text>正文标题</text>
      </svg>
    `;
    const clean = sanitizeAndHydrateCoverSvg(dirty, {
      width: 1175,
      height: 500,
    });
    expect(clean).not.toContain("alert(1)");
    expect(clean).not.toContain("alert(2)");
    expect(clean).not.toContain("foreignObject");
    expect(clean).not.toContain("evil.example");
    expect(clean).not.toContain("data:image/svg+xml");
    expect(clean).toContain("url(#grad1)");
    expect(clean).toContain("正文标题");
  });
});
