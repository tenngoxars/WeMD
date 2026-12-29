import { describe, expect, it } from "vitest";
import { detectSlashTrigger } from "../../components/Editor/Snippets/slashSnippetExtension";

describe("detectSlashTrigger", () => {
  it("行首或缩进后输入 / 正常触发并解析过滤词", () => {
    expect(detectSlashTrigger("/", 1)).toEqual({ from: 0, to: 1, query: "" });
    expect(detectSlashTrigger("正文第一行\n/footer", 13)).toEqual({
      from: 6,
      to: 13,
      query: "footer",
    });
    expect(detectSlashTrigger("  /二维码", 6)).toEqual({
      from: 2,
      to: 6,
      query: "二维码",
    });
  });

  it("正文中间、URL、双斜杠或带空格时不误触发", () => {
    expect(detectSlashTrigger("UI/UX", 5)).toBeNull();
    expect(detectSlashTrigger("https://wemd.app", 16)).toBeNull();
    expect(detectSlashTrigger("// 注释", 2)).toBeNull();
    expect(detectSlashTrigger("/footer ", 8)).toBeNull();
  });

  it("围栏代码块、frontmatter 和公式块内部绝不触发", () => {
    const inFence = "```ts\n/path";
    expect(detectSlashTrigger(inFence, inFence.length)).toBeNull();

    const afterFence = "```ts\nconst a = 1;\n```\n/card";
    expect(detectSlashTrigger(afterFence, afterFence.length)).toEqual({
      from: 23,
      to: 28,
      query: "card",
    });

    const inFrontmatter = "---\ntitle: demo\n/foo";
    expect(detectSlashTrigger(inFrontmatter, inFrontmatter.length)).toBeNull();

    const inMath = "$$\n/frac";
    expect(detectSlashTrigger(inMath, inMath.length)).toBeNull();
  });
});
