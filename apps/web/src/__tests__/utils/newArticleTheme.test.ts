import { describe, expect, it } from "vitest";
import {
  DEFAULT_NEW_ARTICLE_THEME,
  resolveNewArticleThemeSnapshot,
} from "../../utils/newArticleTheme";

describe("resolveNewArticleThemeSnapshot", () => {
  it("主题存在时沿用当前主题并保留 customCSS", () => {
    const result = resolveNewArticleThemeSnapshot(
      {
        themeId: "custom-green",
        themeName: "旧名字",
        customCSS: "body { color: green; }",
      },
      [
        { id: "default", name: "默认主题" },
        { id: "custom-green", name: "森林绿" },
      ],
    );

    expect(result).toEqual({
      themeId: "custom-green",
      themeName: "森林绿",
      customCSS: "body { color: green; }",
    });
  });

  it("主题不存在时回退默认主题", () => {
    const result = resolveNewArticleThemeSnapshot(
      {
        themeId: "deleted-theme",
        themeName: "已删除主题",
        customCSS: "body { color: red; }",
      },
      [{ id: "default", name: "默认主题" }],
    );

    expect(result).toEqual(DEFAULT_NEW_ARTICLE_THEME);
  });

  it("显式设置了默认主题时优先使用默认主题且不泄漏旧主题 CSS", () => {
    const result = resolveNewArticleThemeSnapshot(
      {
        themeId: "default",
        themeName: "默认主题",
        customCSS: "body { color: black; }",
        defaultThemeId: "custom-green",
      },
      [
        { id: "default", name: "默认主题", css: "" },
        { id: "custom-green", name: "森林绿", css: "body { color: green; }" },
      ],
    );

    expect(result).toEqual({
      themeId: "custom-green",
      themeName: "森林绿",
      customCSS: "body { color: green; }",
    });
  });

  it("显式默认主题不存在时降级沿用当前主题", () => {
    const result = resolveNewArticleThemeSnapshot(
      {
        themeId: "custom-green",
        themeName: "森林绿",
        customCSS: "body { color: green; }",
        defaultThemeId: "missing-theme",
      },
      [
        { id: "default", name: "默认主题" },
        { id: "custom-green", name: "森林绿" },
      ],
    );

    expect(result).toEqual({
      themeId: "custom-green",
      themeName: "森林绿",
      customCSS: "body { color: green; }",
    });
  });
});
