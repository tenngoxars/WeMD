// 主题状态管理
import { create } from "zustand";
import {
  builtInThemes,
  isThemeSelectable,
  type CustomTheme,
  type DesignerVariables,
} from "./themes/builtInThemes";
import {
  convertCssToWeChatDarkMode,
  withImageLayoutFallbackCss,
} from "@wemd/core";
import toast from "react-hot-toast";
import { generateCSS } from "../components/Theme/ThemeDesigner/generateCSS";
import { normalizeDesignerVariables } from "../components/Theme/ThemeDesigner/defaults";
import {
  createWorkspaceThemeSlice,
  type WorkspaceThemeSlice,
} from "./themeWorkspaceActions";
import {
  loadMirrorDefaultThemeId,
  loadMirrorThemes,
  persistThemes,
} from "./themePersistence";

// 深色模式 CSS 转换缓存
const darkCssCache = new Map<string, string>();
const DARK_MARK = "/* wemd-wechat-dark-converted */";

const hashCss = (css: string): string => {
  let hash = 0;
  for (let i = 0; i < css.length; i++) {
    hash = (hash << 5) - hash + css.charCodeAt(i);
    hash |= 0;
  }
  return hash.toString(16);
};

const buildDarkCacheKey = (themeId: string, css: string) =>
  `${themeId}:${hashCss(css)}`;
const clearDarkCssCache = () => darkCssCache.clear();

// localStorage 键名
const SELECTED_THEME_KEY = "wemd-selected-theme";

const getBrowserStorage = (): Storage | null => {
  if (typeof window === "undefined") {
    return null;
  }
  try {
    const storage = window.localStorage as Partial<Storage>;
    if (
      typeof storage.getItem !== "function" ||
      typeof storage.setItem !== "function"
    ) {
      return null;
    }
    return storage as Storage;
  } catch {
    return null;
  }
};

// 保存选中主题到 localStorage
const saveSelectedTheme = (themeId: string, themeName: string): void => {
  const storage = getBrowserStorage();
  if (!storage) return;
  try {
    storage.setItem(
      SELECTED_THEME_KEY,
      JSON.stringify({ id: themeId, name: themeName }),
    );
  } catch (error) {
    console.error("保存选中主题失败:", error);
  }
};

// 从 localStorage 加载选中主题
const loadSelectedTheme = (): { id: string; name: string } | null => {
  const storage = getBrowserStorage();
  if (!storage) return null;
  try {
    const stored = storage.getItem(SELECTED_THEME_KEY);
    if (!stored) return null;
    return JSON.parse(stored);
  } catch (error) {
    console.error("加载选中主题失败:", error);
    return null;
  }
};

const resolveValidDefaultThemeId = (
  candidate: string | null | undefined,
  customThemes: CustomTheme[],
): string | null => {
  if (!candidate) return null;
  const matched = [...builtInThemes, ...customThemes].find(
    (t) => t.id === candidate,
  );
  return matched && isThemeSelectable(matched) ? candidate : null;
};

const resolveFallbackTheme = (
  defaultThemeId: string | null,
  customThemes: CustomTheme[],
): { id: string; name: string; css: string } => {
  if (defaultThemeId) {
    const matched = [...builtInThemes, ...customThemes].find(
      (t) => t.id === defaultThemeId,
    );
    if (matched) {
      return { id: matched.id, name: matched.name, css: matched.css };
    }
  }
  return { id: "default", name: "默认主题", css: "" };
};

const initialMirrorThemes = loadMirrorThemes();
const initialDefaultThemeId = resolveValidDefaultThemeId(
  loadMirrorDefaultThemeId(),
  initialMirrorThemes,
);
const initialFallbackTheme = resolveFallbackTheme(
  initialDefaultThemeId,
  initialMirrorThemes,
);

// 初始化选中的主题（验证存在性）
const initialSelectedTheme = (() => {
  const saved = loadSelectedTheme();
  if (!saved) return null;
  const allThemes = [...builtInThemes, ...initialMirrorThemes];
  const exists = allThemes.some((t) => t.id === saved.id);
  return exists ? saved : null;
})();

/**
 * 主题 Store 接口
 */
export interface ThemeStore extends WorkspaceThemeSlice {
  // 当前主题
  themeId: string;
  themeName: string;
  customCSS: string;
  /** 显式设置的默认主题 ID；null 表示未固定，新建文章沿用当前主题 */
  defaultThemeId: string | null;

  // 自定义主题列表
  customThemes: CustomTheme[];

  // 主题操作
  selectTheme: (themeId: string) => void;
  setDefaultTheme: (themeId: string | null) => void;
  /** 解析当前有效的兜底主题（优先 defaultThemeId，否则内置 default） */
  getDefaultTheme: () => { id: string; name: string; css: string };
  setCustomCSS: (css: string) => void;
  getThemeCSS: (themeId: string, darkMode?: boolean) => string;

  getAllThemes: () => CustomTheme[];

  // 主题 CRUD
  createTheme: (
    name: string,
    editorMode: "visual" | "css",
    css?: string,
    designerVariables?: DesignerVariables,
  ) => CustomTheme;
  updateTheme: (
    id: string,
    updates: Partial<
      Pick<CustomTheme, "name" | "css" | "designerVariables" | "editorMode">
    >,
  ) => void;
  deleteTheme: (id: string) => void;
  duplicateTheme: (id: string, newName: string) => CustomTheme;

  // 导入导出
  /** 导出主题为 JSON 文件（含 designerVariables，可再次导入编辑） */
  exportTheme: (id: string) => void;
  /** 导出主题为 CSS 文件（纯样式代码） */
  exportThemeCSS: (id: string) => void;
  /** 从 JSON 或 CSS 文件导入主题 */
  importTheme: (file: File) => Promise<boolean>;
}

export const useThemeStore = create<ThemeStore>((set, get) => {
  // 文件夹首次生成主题文件时才产生 workspaceId，写入后需要回填
  const persist = (
    themes: CustomTheme[],
    nextDefaultThemeId?: string | null,
  ) => {
    const {
      workspaceBackend,
      workspaceId,
      workspaceFileBroken,
      defaultThemeId,
    } = get();
    const targetDefault =
      nextDefaultThemeId !== undefined ? nextDefaultThemeId : defaultThemeId;
    // 文件夹主题文件损坏时只更新镜像，避免以新 workspaceId 盲写覆盖损坏文件
    const nextWorkspaceId = workspaceFileBroken
      ? persistThemes(themes, null, null, targetDefault)
      : persistThemes(themes, workspaceBackend, workspaceId, targetDefault);
    if (nextWorkspaceId && nextWorkspaceId !== workspaceId) {
      set({ workspaceId: nextWorkspaceId });
    }
  };

  return {
    ...createWorkspaceThemeSlice(set, get, {
      persist,
      clearDarkCssCache,
      saveSelectedTheme,
      resolveValidDefaultThemeId,
      resolveFallbackTheme,
    }),
    themeId: initialSelectedTheme?.id ?? initialFallbackTheme.id,
    themeName: initialSelectedTheme?.name ?? initialFallbackTheme.name,
    customCSS: "",
    defaultThemeId: initialDefaultThemeId,
    customThemes: initialMirrorThemes,

    selectTheme: (themeId: string) => {
      const allThemes = get().getAllThemes();
      const theme = allThemes.find((t) => t.id === themeId);
      if (theme) {
        clearDarkCssCache();
        set({
          themeId: theme.id,
          themeName: theme.name,
          customCSS: theme.css,
        });
        saveSelectedTheme(theme.id, theme.name);
      }
    },

    setDefaultTheme: (themeId: string | null) => {
      const state = get();
      if (!themeId) {
        set({ defaultThemeId: null });
        persist(state.customThemes, null);
        return;
      }
      const target = state.getAllThemes().find((t) => t.id === themeId);
      if (!target || !isThemeSelectable(target)) {
        toast.error("该主题不可设为默认主题");
        return;
      }
      set({ defaultThemeId: themeId });
      persist(state.customThemes, themeId);
    },

    getDefaultTheme: () => {
      const state = get();
      return resolveFallbackTheme(state.defaultThemeId, state.customThemes);
    },

    setCustomCSS: (css: string) => {
      clearDarkCssCache();
      set({ customCSS: css });
    },

    getThemeCSS: (themeId: string, darkMode?: boolean) => {
      const state = get();

      // 先查找内置主题
      const builtIn = builtInThemes.find((t) => t.id === themeId);
      let css = builtIn ? builtIn.css : "";

      // 再查找自定义主题（前置多图排版基础样式，避免老版本/外部 CSS 主题缺失布局规则）
      if (!css) {
        const custom = state.customThemes.find((t) => t.id === themeId);
        css = custom
          ? withImageLayoutFallbackCss(custom.css)
          : builtInThemes[0].css;
      }

      // 深色模式下：使用微信颜色转换算法
      if (darkMode) {
        const cacheKey = buildDarkCacheKey(themeId, css);
        if (darkCssCache.has(cacheKey)) {
          return darkCssCache.get(cacheKey) as string;
        }
        const converted = css.includes(DARK_MARK)
          ? css
          : convertCssToWeChatDarkMode(css);
        darkCssCache.set(cacheKey, converted);
        return converted;
      }

      return css;
    },

    getAllThemes: () => {
      const state = get();
      return [...builtInThemes, ...state.customThemes];
    },

    createTheme: (
      name: string,
      editorMode: "visual" | "css",
      css?: string,
      designerVariables?: DesignerVariables,
    ) => {
      const state = get();
      const trimmedName = name.trim() || "未命名主题";
      const themeCSS =
        css || state.customCSS || state.getThemeCSS(state.themeId);

      const newTheme: CustomTheme = {
        id: `custom-${Date.now()}-${Math.random().toString(36).substring(2, 11)}`,
        name: trimmedName,
        css: themeCSS,
        isBuiltIn: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        editorMode,
        designerVariables:
          editorMode === "visual" ? designerVariables : undefined,
      };

      const nextCustomThemes = [...state.customThemes, newTheme];
      persist(nextCustomThemes);
      clearDarkCssCache();
      set({ customThemes: nextCustomThemes });

      return newTheme;
    },

    updateTheme: (
      id: string,
      updates: Partial<
        Pick<CustomTheme, "name" | "css" | "designerVariables" | "editorMode">
      >,
    ) => {
      const state = get();
      const themeIndex = state.customThemes.findIndex((t) => t.id === id);

      if (themeIndex === -1) {
        // 工作区切换后目标主题可能已不存在，必须让用户看见，避免误以为已保存
        console.warn(`主题 ${id} 未找到或为内置主题`);
        toast.error("该主题已不在当前本地文件夹，请改用“新建自定义主题”保存");
        return;
      }

      const existingTheme = state.customThemes[themeIndex];
      const updatedTheme: CustomTheme = {
        ...existingTheme,
        ...updates,
        updatedAt: new Date().toISOString(),
      };

      const nextCustomThemes = [
        ...state.customThemes.slice(0, themeIndex),
        updatedTheme,
        ...state.customThemes.slice(themeIndex + 1),
      ];

      persist(nextCustomThemes);
      clearDarkCssCache();
      set({ customThemes: nextCustomThemes });

      // 如果是当前主题，同步更新名称与实时 CSS
      if (state.themeId === id) {
        set({ themeName: updatedTheme.name, customCSS: updatedTheme.css });
      }
    },

    deleteTheme: (id: string) => {
      const state = get();
      const theme = state.customThemes.find((t) => t.id === id);

      if (!theme) {
        // 工作区切换后目标主题可能已不存在，必须让用户看见，避免误以为已删除
        console.warn(`主题 ${id} 未找到或为内置主题`);
        toast.error("该主题已不在当前本地文件夹，可能已在其他设备上移除");
        return;
      }

      const nextCustomThemes = state.customThemes.filter((t) => t.id !== id);
      const nextDefaultThemeId =
        state.defaultThemeId === id ? null : state.defaultThemeId;
      persist(nextCustomThemes, nextDefaultThemeId);
      clearDarkCssCache();
      set({
        customThemes: nextCustomThemes,
        defaultThemeId: nextDefaultThemeId,
      });

      // 如果删除的是当前主题，切换到有效默认主题或内置默认
      if (state.themeId === id) {
        const fallback = resolveFallbackTheme(
          nextDefaultThemeId,
          nextCustomThemes,
        );
        set({
          themeId: fallback.id,
          themeName: fallback.name,
          customCSS: fallback.id === "default" ? "" : fallback.css,
        });
        saveSelectedTheme(fallback.id, fallback.name);
      }
    },

    duplicateTheme: (id: string, newName: string) => {
      const state = get();
      const allThemes = state.getAllThemes();
      const sourceTheme = allThemes.find((t) => t.id === id);

      if (!sourceTheme) {
        throw new Error(`主题 ${id} 未找到`);
      }

      // 复制时保留源主题的编辑模式和变量
      const editorMode = sourceTheme.editorMode || "css";
      return state.createTheme(
        newName,
        editorMode,
        sourceTheme.css,
        sourceTheme.designerVariables,
      );
    },

    exportTheme: (id: string) => {
      const state = get();
      const theme = state.customThemes.find((t) => t.id === id);
      if (!theme || theme.editorMode !== "visual" || !theme.designerVariables) {
        console.warn("只能导出可视化编辑的主题");
        return;
      }

      const exportData = {
        version: 1,
        name: theme.name,
        editorMode: "visual",
        designerVariables: theme.designerVariables,
      };

      const blob = new Blob([JSON.stringify(exportData, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${theme.name}.json`;
      a.click();
      URL.revokeObjectURL(url);
    },

    /**
     * 导出主题为 CSS 文件
     * @param id - 主题 ID
     */
    exportThemeCSS: (id: string) => {
      const state = get();
      const theme = state.customThemes.find((t) => t.id === id);
      if (!theme) {
        console.warn("主题未找到");
        return;
      }

      const blob = new Blob([theme.css], {
        type: "text/css",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${theme.name}.css`;
      a.click();
      URL.revokeObjectURL(url);
    },

    importTheme: async (file: File): Promise<boolean> => {
      const resolveUniqueName = (rawName: string): string => {
        const baseName = rawName.trim() || "导入主题";
        const existingNames = get().customThemes.map((t) => t.name);
        if (!existingNames.includes(baseName)) return baseName;
        let suffix = 1;
        while (existingNames.includes(`${baseName} (${suffix})`)) {
          suffix++;
        }
        return `${baseName} (${suffix})`;
      };

      try {
        const text = await file.text();
        const trimmed = text.trim();
        if (!trimmed) return false;

        const lowerName = file.name.toLowerCase();
        const isExplicitCss =
          lowerName.endsWith(".css") || file.type === "text/css";
        const isExplicitJson =
          !isExplicitCss &&
          (lowerName.endsWith(".json") ||
            file.type === "application/json" ||
            trimmed.startsWith("{") ||
            trimmed.startsWith("["));
        const isCssFile =
          isExplicitCss ||
          (!isExplicitJson && trimmed.includes("{") && trimmed.includes("}"));

        if (isCssFile) {
          // 基本 CSS 规则校验：至少包含一对大括号声明块，防止误把乱码文本导入
          if (!trimmed.includes("{") || !trimmed.includes("}")) {
            console.error("无效的 CSS 主题文件：未检测到样式规则");
            return false;
          }
          const baseName =
            file.name.replace(/\.css$/i, "") || "导入的 CSS 主题";
          get().createTheme(resolveUniqueName(baseName), "css", trimmed);
          return true;
        }

        const parsed: unknown = JSON.parse(text);
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
          console.error("无效的主题文件格式：根节点必须为对象");
          return false;
        }
        const data = parsed as {
          version?: unknown;
          name?: unknown;
          editorMode?: unknown;
          css?: unknown;
          designerVariables?: unknown;
        };

        if (typeof data.name !== "string" || !data.name.trim()) {
          console.error("无效的主题文件格式：缺少主题名称");
          return false;
        }

        if (
          data.designerVariables &&
          typeof data.designerVariables === "object" &&
          !Array.isArray(data.designerVariables)
        ) {
          const normalized = normalizeDesignerVariables(
            data.designerVariables as Partial<DesignerVariables>,
          );
          const css = generateCSS(normalized);
          get().createTheme(
            resolveUniqueName(data.name),
            "visual",
            css,
            normalized,
          );
          return true;
        }

        if (typeof data.css === "string" && data.css.trim()) {
          get().createTheme(resolveUniqueName(data.name), "css", data.css);
          return true;
        }

        console.error("无效的主题文件格式：缺少必要字段");
        return false;
      } catch (error) {
        console.error("导入主题失败:", error);
        return false;
      }
    },
  };
});

// 导出内置主题供其他模块使用
export { builtInThemes };
export type { CustomTheme };
