import { describe, expect, it } from "vitest";
import { lintWechatCss } from "../../components/Theme/wechatCssLinter";

describe("wechatCssLinter", () => {
  it("flags微信端会删除或忽略的高风险规则并报告准确行号", () => {
    const css = [
      "/* position: absolute; 注释内不应误报 */",
      "#wemd blockquote {",
      "  position: relative;",
      "  backdrop-filter: blur(8px);",
      "}",
      "@import url('https://example.com/a.css');",
      "@font-face { font-family: Demo; }",
      "#other-id .title { color: #333333; }",
      "@keyframes fade { from { opacity: 0; } to { opacity: 1; } }",
    ].join("\n");

    const issues = lintWechatCss(css);
    const byId = new Map(issues.map((item) => [item.id, item]));

    expect(byId.get("position")?.line).toBe(3);
    expect(byId.get("backdrop-filter")?.line).toBe(4);
    expect(byId.get("at-import")?.line).toBe(6);
    expect(byId.get("font-face")?.line).toBe(7);
    expect(byId.get("non-wemd-id-selector")?.line).toBe(8);
    expect(byId.get("keyframes-animation")?.line).toBe(9);
  });

  it("不会将十六进制颜色或 #wemd 选择器误判为非法 ID", () => {
    const css = `
#wemd h2 .content {
  color: #07C160;
  border-left: 4px solid #1890FF;
  background: #F4FBF7;
}
`;
    expect(lintWechatCss(css)).toEqual([]);
  });

  it("支持多行选择器、换行开括号与同行多规则中的非法 ID 选择器检测", () => {
    const multiLine = ["#custom-a,", "#wemd h1 {", "  color: #333;", "}"].join(
      "\n",
    );
    expect(lintWechatCss(multiLine)[0]).toMatchObject({
      id: "non-wemd-id-selector",
      line: 1,
    });

    const sameLineMultiRule =
      "#wemd p { color: #333; } #custom-b { color: red; }";
    expect(lintWechatCss(sameLineMultiRule)[0]).toMatchObject({
      id: "non-wemd-id-selector",
      line: 1,
    });

    const hyphenatedId = "#wemd-custom { color: #333; }";
    expect(lintWechatCss(hyphenatedId)[0]).toMatchObject({
      id: "non-wemd-id-selector",
      line: 1,
    });
  });
});
