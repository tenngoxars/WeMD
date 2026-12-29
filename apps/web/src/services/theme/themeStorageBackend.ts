// 工作区自定义主题的读写后端：基于通用 workspaceJsonBackend
import type { CustomTheme } from "../../store/themes/builtInThemes";
import {
  createWorkspaceJsonBackend,
  type WorkspaceBackendOptions,
  type WorkspaceJsonBackend,
} from "../workspaceJsonBackend";

/** 隐藏目录，避免主题文件进入文章列表与 watcher */
export const WORKSPACE_THEME_PATH = ".wemd/themes.json";
export const WORKSPACE_THEME_VERSION = 1;

export interface WorkspaceThemeFile {
  version: number;
  /** 标识文件夹本身；Web 端工作区名只是显示名，不能作为稳定 key */
  workspaceId: string;
  themes: CustomTheme[];
  /** 可选：该工作区显式设置的默认主题 ID */
  defaultThemeId?: string;
}

export type WorkspaceThemeBackend = WorkspaceJsonBackend<WorkspaceThemeFile>;

export const createWorkspaceId = (): string =>
  typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `ws-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;

export const buildWorkspaceThemeFile = (
  themes: CustomTheme[],
  workspaceId?: string,
  defaultThemeId?: string | null,
): WorkspaceThemeFile => ({
  version: WORKSPACE_THEME_VERSION,
  workspaceId: workspaceId || createWorkspaceId(),
  themes,
  ...(defaultThemeId ? { defaultThemeId } : {}),
});

export const serializeWorkspaceThemeFile = (data: WorkspaceThemeFile): string =>
  JSON.stringify(data, null, 2);

export const parseWorkspaceThemeFile = (raw: string): WorkspaceThemeFile => {
  const parsed = JSON.parse(raw) as Partial<WorkspaceThemeFile>;
  if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.themes)) {
    throw new Error("主题文件格式不正确");
  }
  const defaultThemeId =
    typeof parsed.defaultThemeId === "string" && parsed.defaultThemeId.trim()
      ? parsed.defaultThemeId.trim()
      : undefined;
  return {
    version:
      typeof parsed.version === "number"
        ? parsed.version
        : WORKSPACE_THEME_VERSION,
    workspaceId: parsed.workspaceId || createWorkspaceId(),
    themes: parsed.themes as CustomTheme[],
    ...(defaultThemeId ? { defaultThemeId } : {}),
  };
};

export const createWorkspaceThemeBackend = (
  options: WorkspaceBackendOptions,
): WorkspaceThemeBackend | null =>
  createWorkspaceJsonBackend(options, {
    path: WORKSPACE_THEME_PATH,
    hasDesktopApi: (fs) => typeof fs?.readThemes === "function",
    readDesktop: (fs) => fs.readThemes(),
    writeDesktop: (fs, content) => fs.writeThemes(content),
    parse: parseWorkspaceThemeFile,
    serialize: serializeWorkspaceThemeFile,
    label: "主题文件",
  });
