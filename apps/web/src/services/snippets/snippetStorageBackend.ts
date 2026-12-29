// 工作区内容片段的读写后端：基于通用 workspaceJsonBackend
import type { Snippet } from "./snippetTypes";
import {
  createWorkspaceJsonBackend,
  type WorkspaceBackendOptions,
  type WorkspaceJsonBackend,
} from "../workspaceJsonBackend";

/** 隐藏目录，避免片段文件进入文章列表与 watcher */
export const WORKSPACE_SNIPPETS_PATH = ".wemd/snippets.json";
export const WORKSPACE_SNIPPETS_VERSION = 1;

export interface WorkspaceSnippetsFile {
  version: number;
  snippets: Snippet[];
}

export type WorkspaceSnippetBackend =
  WorkspaceJsonBackend<WorkspaceSnippetsFile>;

export const buildWorkspaceSnippetsFile = (
  snippets: Snippet[],
): WorkspaceSnippetsFile => ({ version: WORKSPACE_SNIPPETS_VERSION, snippets });

export const serializeWorkspaceSnippetsFile = (
  data: WorkspaceSnippetsFile,
): string => JSON.stringify(data, null, 2);

export const parseWorkspaceSnippetsFile = (
  raw: string,
): WorkspaceSnippetsFile => {
  const parsed = JSON.parse(raw) as Partial<WorkspaceSnippetsFile>;
  if (
    !parsed ||
    typeof parsed !== "object" ||
    !Array.isArray(parsed.snippets)
  ) {
    throw new Error("片段文件格式不正确");
  }
  return {
    version:
      typeof parsed.version === "number"
        ? parsed.version
        : WORKSPACE_SNIPPETS_VERSION,
    snippets: parsed.snippets as Snippet[],
  };
};

export const createWorkspaceSnippetBackend = (
  options: WorkspaceBackendOptions,
): WorkspaceSnippetBackend | null =>
  createWorkspaceJsonBackend(options, {
    path: WORKSPACE_SNIPPETS_PATH,
    hasDesktopApi: (fs) => typeof fs?.readSnippets === "function",
    readDesktop: (fs) => fs.readSnippets(),
    writeDesktop: (fs, content) => fs.writeSnippets(content),
    parse: parseWorkspaceSnippetsFile,
    serialize: serializeWorkspaceSnippetsFile,
    label: "片段文件",
  });
