import { describe, expect, it } from "vitest";
import {
  buildEditorSnippetInsertion,
  expandSnippet,
  extractArticleTitle,
  filterSnippets,
  resolveArticleSnippetContext,
} from "../../services/snippets/snippetExpand";
import {
  inspectSnippetVisual,
  normalizeTrigger,
  type Snippet,
} from "../../services/snippets/snippetTypes";

describe("snippetExpand", () => {
  it("展开 {{title}}、{{date}} 与 {{cursor}}，并保留实时变量 {{wordCount}} / {{readTime}}", () => {
    const fixedDate = new Date(2026, 11, 29);
    const result = expandSnippet(
      "《{{title}}》（{{date}}）\n全文约 {{wordCount}} 字，预计阅读 {{readTime}} 分钟。{{cursor}}（完）",
      {
        title: "效率工具实践",
        now: fixedDate,
      },
    );

    expect(result.text).toBe(
      "《效率工具实践》（2026-12-29）\n全文约 {{wordCount}} 字，预计阅读 {{readTime}} 分钟。（完）",
    );
    expect(result.text.slice(0, result.cursorOffset)).toBe(
      "《效率工具实践》（2026-12-29）\n全文约 {{wordCount}} 字，预计阅读 {{readTime}} 分钟。",
    );
  });

  it("文章标题中包含双花括号时不会被二次展开", () => {
    const result = expandSnippet("标题：{{title}}", {
      title: "聊聊 {{date}} 和 {{cursor}}",
      now: new Date(2026, 11, 29),
    });
    expect(result.text).toBe("标题：聊聊 {{date}} 和 {{cursor}}");
    expect(result.cursorOffset).toBe(result.text.length);
  });

  it("提取文章标题时跳过 frontmatter 与代码块中的 # 注释", () => {
    const doc = [
      "---",
      "title: meta",
      "---",
      "```bash",
      "# 这是注释不是标题",
      "```",
      "# 真正的文章标题",
      "正文内容若干字",
    ].join("\n");

    expect(extractArticleTitle(doc, "备选文件名.md")).toBe("真正的文章标题");
    expect(extractArticleTitle("没有一级标题的正文", "周刊第10期.md")).toBe(
      "周刊第10期",
    );

    const ctx = resolveArticleSnippetContext(doc, "备选.md");
    expect(ctx.title).toBe("真正的文章标题");
    expect(ctx.wordCount).toBeGreaterThan(0);
    expect(ctx.readTime).toBe(1);
  });

  it("块级片段插入到文字末尾时自动补前后空行，单行片段紧贴插入", () => {
    const blockInsert = buildEditorSnippetInsertion(
      "第一段正文第二段",
      5,
      5,
      "---\n\n文末引导{{cursor}}",
    );
    expect(blockInsert.insert).toBe("\n\n---\n\n文末引导\n\n");
    expect(
      blockInsert.insert.slice(0, blockInsert.cursorPos - blockInsert.from),
    ).toBe("\n\n---\n\n文末引导");

    const inlineInsert = buildEditorSnippetInsertion(
      "你好世界",
      2,
      2,
      "**重点{{cursor}}**",
    );
    expect(inlineInsert.insert).toBe("**重点**");
    expect(inlineInsert.cursorPos).toBe(6);
  });

  it("文档开头插入块级片段不额外增加前导空行", () => {
    const insert = buildEditorSnippetInsertion(
      "",
      0,
      0,
      "![二维码](https://img.wemd.app/qr.png)",
    );
    expect(insert.insert).toBe("![二维码](https://img.wemd.app/qr.png)");
  });
});

describe("inspectSnippetVisual & filterSnippets", () => {
  it("识别单张纯图、动效、多图及普通文本摘要", () => {
    const img = inspectSnippetVisual(
      "![公众号二维码](https://img.wemd.app/qr.png)",
    );
    expect(img.kind).toBe("image");
    expect(img.thumbnailUrl).toBe("https://img.wemd.app/qr.png");
    expect(img.summary).toBe("图片：公众号二维码");

    const motion = inspectSnippetVisual(
      "::: click-expand\n![a](https://a.com/1.png)\n:::",
    );
    expect(motion.kind).toBe("motion");
    expect(motion.badge).toBe("动效");

    const gallery = inspectSnippetVisual(
      "::: image-2col\n![a](https://a.com/1.png)\n:::",
    );
    expect(gallery.kind).toBe("gallery");
    expect(gallery.badge).toBe("多图");

    expect(normalizeTrigger("  /Footer Key ")).toBe("footer-key");
  });

  it("空查询保持用户自定义顺序，搜索优先匹配短码", () => {
    const list: Snippet[] = [
      {
        id: "1",
        name: "普通卡片",
        trigger: "note",
        content: "footer 文本",
        updatedAt: 10,
      },
      {
        id: "2",
        name: "文末引导",
        trigger: "footer",
        content: "点赞关注",
        updatedAt: 5,
      },
      { id: "3", name: "首条片段", content: "随便写", updatedAt: 1 },
    ];

    expect(filterSnippets(list, "").map((s) => s.id)).toEqual(["1", "2", "3"]);
    expect(filterSnippets(list, "footer").map((s) => s.id)).toEqual(["2", "1"]);
  });
});
