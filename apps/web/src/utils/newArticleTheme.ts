interface ThemeStateLike {
  themeId?: string;
  themeName?: string;
  customCSS?: string;
  defaultThemeId?: string | null;
}

interface ThemeOptionLike {
  id: string;
  name: string;
  css?: string;
}

export interface NewArticleThemeSnapshot {
  themeId: string;
  themeName: string;
  customCSS: string;
}

export const DEFAULT_NEW_ARTICLE_THEME: NewArticleThemeSnapshot = {
  themeId: "default",
  themeName: "默认主题",
  customCSS: "",
};

export function resolveNewArticleThemeSnapshot(
  themeState: ThemeStateLike,
  themes: ThemeOptionLike[],
): NewArticleThemeSnapshot {
  if (themeState.defaultThemeId) {
    const defaultTheme = themes.find(
      (item) => item.id === themeState.defaultThemeId,
    );
    if (defaultTheme) {
      return {
        themeId: defaultTheme.id,
        themeName: defaultTheme.name || "默认主题",
        customCSS:
          defaultTheme.id === themeState.themeId
            ? (themeState.customCSS ?? defaultTheme.css ?? "")
            : (defaultTheme.css ?? ""),
      };
    }
  }

  const matchedTheme = themes.find((item) => item.id === themeState.themeId);
  if (!matchedTheme) {
    return { ...DEFAULT_NEW_ARTICLE_THEME };
  }

  return {
    themeId: matchedTheme.id,
    themeName: matchedTheme.name || themeState.themeName || "默认主题",
    customCSS: themeState.customCSS ?? "",
  };
}
