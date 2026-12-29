import { describe, expect, it } from "vitest";
import {
  countArticleWords,
  createMarkdownParser,
  estimateReadMinutes,
} from "../index";

describe("markdown-it-article-vars", () => {
  it("实时渲染正文中的 {{wordCount}} 与 {{readTime}}，并随字数变化自动更新", () => {
    const parser = createMarkdownParser();
    const shortDoc =
      "全文约 {{wordCount}} 字，预计阅读 {{readTime}} 分钟。\n\n你好世界";
    const shortHtml = parser.render(shortDoc);
    const shortWords = countArticleWords(shortDoc);

    expect(shortHtml).toContain(`全文约 ${shortWords} 字`);
    expect(shortHtml).toContain("预计阅读 1 分钟");

    const longBody = "这是一段用于测试阅读时长增长的正文内容。".repeat(45);
    const longDoc = `全文约 {{wordCount}} 字，预计阅读 {{readTime}} 分钟。\n\n${longBody}`;
    const longHtml = parser.render(longDoc);
    const longWords = countArticleWords(longDoc);
    const longMinutes = estimateReadMinutes(longWords);

    expect(longWords).toBeGreaterThan(800);
    expect(longMinutes).toBeGreaterThanOrEqual(3);
    expect(longHtml).toContain(`全文约 ${longWords} 字`);
    expect(longHtml).toContain(`预计阅读 ${longMinutes} 分钟`);
  });

  it("跳过行内代码与围栏代码块中的变量标记", () => {
    const parser = createMarkdownParser();
    const doc = [
      "行内示例：`{{wordCount}}` 与 `{{readTime}}`。",
      "",
      "```md",
      "{{wordCount}} / {{readTime}}",
      "```",
    ].join("\n");

    const html = parser.render(doc);
    expect(html).toContain("<code>{{wordCount}}</code>");
    expect(html).toContain("<code>{{readTime}}</code>");
    expect(html).toContain("{{wordCount}} / {{readTime}}");
  });

  it("同段含 | 分隔符时不被 markdown-it-ruby 抢先吞掉", () => {
    const parser = createMarkdownParser();
    const doc = "> 全文约 {{wordCount}} 字 | 预计阅读 {{readTime}} 分钟";
    const html = parser.render(doc);

    expect(html).not.toContain("<ruby>");
    expect(html).toContain(
      `全文约 ${countArticleWords(doc)} 字 | 预计阅读 1 分钟`,
    );
  });

  it("支持通过 env.articleVars 注入外部文章统计（用于片段预览）", () => {
    const parser = createMarkdownParser();
    const html = parser.render("共 {{wordCount}} 字 / {{readTime}} 分钟", {
      articleVars: { wordCount: 1600, readTime: 4 },
    });
    expect(html).toContain("共 1600 字 / 4 分钟");
  });
});
