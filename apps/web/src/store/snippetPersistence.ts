// 内容片段持久化：工作区文件夹为真源，localStorage 仅作镜像
import {
  createSnippetId,
  createStarterSnippets,
  normalizeTrigger,
  type Snippet,
} from "../services/snippets/snippetTypes";
import {
  WORKSPACE_SNIPPETS_VERSION,
  type WorkspaceSnippetBackend,
} from "../services/snippets/snippetStorageBackend";

const MIRROR_KEY = "wemd-snippets";

const getBrowserStorage = (): Storage | null => {
  if (typeof window === "undefined") return null;
  try {
    const s = window.localStorage as Partial<Storage>;
    return typeof s.getItem === "function" && typeof s.setItem === "function"
      ? (s as Storage)
      : null;
  } catch {
    return null;
  }
};

export const normalizeSnippets = (raw: unknown[]): Snippet[] => {
  const seen = new Set<string>();
  const result: Snippet[] = [];

  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const c = item as Partial<Snippet>;
    if (typeof c.content !== "string") continue;

    let id =
      typeof c.id === "string" && c.id.trim() ? c.id.trim() : createSnippetId();
    if (seen.has(id)) id = createSnippetId();
    seen.add(id);

    const trigger = normalizeTrigger(
      typeof c.trigger === "string" ? c.trigger : undefined,
    );
    const name =
      typeof c.name === "string" && c.name.trim()
        ? c.name.trim()
        : "未命名片段";
    result.push({
      id,
      name,
      ...(trigger ? { trigger } : {}),
      content: c.content,
      updatedAt:
        typeof c.updatedAt === "number" && Number.isFinite(c.updatedAt)
          ? c.updatedAt
          : Date.now(),
    });
  }

  return result;
};

export const loadMirrorSnippets = (): Snippet[] => {
  const storage = getBrowserStorage();
  if (!storage) return createStarterSnippets();
  try {
    const stored = storage.getItem(MIRROR_KEY);
    const parsed = stored === null ? null : JSON.parse(stored);
    return Array.isArray(parsed)
      ? normalizeSnippets(parsed)
      : createStarterSnippets();
  } catch (error) {
    console.error("加载本机片段失败:", error);
    return createStarterSnippets();
  }
};

export const saveMirrorSnippets = (snippets: Snippet[]): void => {
  try {
    getBrowserStorage()?.setItem(MIRROR_KEY, JSON.stringify(snippets));
  } catch (error) {
    console.error("保存本机片段失败:", error);
  }
};

export interface WorkspaceSnippetLoadResult {
  snippets: Snippet[];
  fromWorkspaceFile: boolean;
}

export const loadWorkspaceSnippets = async (
  backend: WorkspaceSnippetBackend,
): Promise<WorkspaceSnippetLoadResult> => {
  const file = await backend.read();
  if (file) {
    return {
      snippets: normalizeSnippets(file.snippets),
      fromWorkspaceFile: true,
    };
  }
  // 新工作区尚无 .wemd/snippets.json 时使用干净默认模板，避免串入其他工作区或浏览器的旧缓存
  return { snippets: createStarterSnippets(), fromWorkspaceFile: false };
};

export const serializeSnippetsExport = (snippets: Snippet[]): string =>
  JSON.stringify(
    {
      version: WORKSPACE_SNIPPETS_VERSION,
      exportedAt: new Date().toISOString(),
      snippets,
    },
    null,
    2,
  );

export const parseImportedSnippets = (raw: string): Snippet[] => {
  const parsed = JSON.parse(raw) as unknown;
  const list = Array.isArray(parsed)
    ? parsed
    : parsed &&
        typeof parsed === "object" &&
        Array.isArray((parsed as { snippets?: unknown }).snippets)
      ? (parsed as { snippets: unknown[] }).snippets
      : null;

  if (!list) throw new Error("导入文件格式不正确，应为 WeMD 片段 JSON");
  const normalized = normalizeSnippets(list);
  if (normalized.length === 0) throw new Error("未在文件中找到有效片段");
  return normalized;
};
