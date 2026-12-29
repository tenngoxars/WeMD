import { create } from "zustand";
import toast from "react-hot-toast";
import {
  createSnippetId,
  normalizeTrigger,
  type Snippet,
} from "../services/snippets/snippetTypes";
import {
  buildWorkspaceSnippetsFile,
  type WorkspaceSnippetBackend,
} from "../services/snippets/snippetStorageBackend";
import {
  loadMirrorSnippets,
  loadWorkspaceSnippets,
  parseImportedSnippets,
  saveMirrorSnippets,
  serializeSnippetsExport,
} from "./snippetPersistence";

export interface SnippetDraft {
  name: string;
  trigger?: string;
  content: string;
}

export interface SnippetStoreState {
  snippets: Snippet[];
  workspaceBackend: WorkspaceSnippetBackend | null;
  workspaceLoading: boolean;
  workspaceFileBroken: boolean;
  hasWorkspaceFile: boolean;

  setWorkspaceBackend: (backend: WorkspaceSnippetBackend | null) => void;
  loadWorkspaceSnippets: () => Promise<void>;
  createSnippet: (draft: SnippetDraft) => Snippet;
  updateSnippet: (id: string, patch: Partial<SnippetDraft>) => void;
  deleteSnippet: (id: string) => Snippet | null;
  restoreSnippet: (snippet: Snippet) => void;
  duplicateSnippet: (id: string) => Snippet | null;
  reorderSnippets: (
    fromId: string,
    toId: string,
    position?: "before" | "after",
  ) => void;
  exportSnippetsJson: () => string;
  importSnippetsJson: (raw: string) => number;
}

export const useSnippetStore = create<SnippetStoreState>((set, get) => {
  const persist = (snippets: Snippet[]) => {
    set({ snippets });
    const { workspaceBackend, workspaceLoading, workspaceFileBroken } = get();
    // 浏览器模式或工作区文件损坏时写本机镜像，绝不覆盖损坏文件
    if (!workspaceBackend || workspaceFileBroken) {
      saveMirrorSnippets(snippets);
      return;
    }
    // 新工作区仍在异步加载期间，阻止盲写覆盖
    if (workspaceLoading) return;

    void workspaceBackend
      .write(buildWorkspaceSnippetsFile(snippets))
      .then(() => {
        if (get().workspaceBackend === workspaceBackend) {
          set({ hasWorkspaceFile: true });
        }
      })
      .catch((error) => {
        console.error("保存工作区片段失败:", error);
        toast.error("写入工作区片段文件失败");
      });
  };

  return {
    snippets: loadMirrorSnippets(),
    workspaceBackend: null,
    workspaceLoading: false,
    workspaceFileBroken: false,
    hasWorkspaceFile: false,

    setWorkspaceBackend: (backend) => {
      if (get().workspaceBackend === backend) return;
      set({
        workspaceBackend: backend,
        workspaceLoading: Boolean(backend),
        workspaceFileBroken: false,
        hasWorkspaceFile: false,
        // 切换新工作区时清空残留；退出工作区则回落本机镜像
        snippets: backend ? [] : loadMirrorSnippets(),
      });
    },

    loadWorkspaceSnippets: async () => {
      const backend = get().workspaceBackend;
      if (!backend) return;
      try {
        const result = await loadWorkspaceSnippets(backend);
        if (get().workspaceBackend !== backend) return;
        set({
          snippets: result.snippets,
          workspaceLoading: false,
          workspaceFileBroken: false,
          hasWorkspaceFile: result.fromWorkspaceFile,
        });
      } catch (error) {
        if (get().workspaceBackend !== backend) return;
        console.error("读取工作区片段失败:", error);
        toast.error("本地文件夹中的片段文件无法读取，本次使用本机片段");
        set({
          snippets: loadMirrorSnippets(),
          workspaceLoading: false,
          workspaceFileBroken: true,
          hasWorkspaceFile: false,
        });
      }
    },

    createSnippet: (draft) => {
      const trigger = normalizeTrigger(draft.trigger);
      const snippet: Snippet = {
        id: createSnippetId(),
        name: draft.name.trim() || "未命名片段",
        ...(trigger ? { trigger } : {}),
        content: draft.content,
        updatedAt: Date.now(),
      };
      persist([snippet, ...get().snippets]);
      return snippet;
    },

    updateSnippet: (id, patch) => {
      const current = get().snippets;
      if (!current.some((item) => item.id === id)) return;
      persist(
        current.map((item) => {
          if (item.id !== id) return item;
          const nextTrigger =
            patch.trigger !== undefined
              ? normalizeTrigger(patch.trigger)
              : item.trigger;
          const next: Snippet = {
            ...item,
            name: patch.name ?? item.name,
            content: patch.content ?? item.content,
            updatedAt: Date.now(),
          };
          if (nextTrigger) next.trigger = nextTrigger;
          else delete next.trigger;
          return next;
        }),
      );
    },

    deleteSnippet: (id) => {
      const target = get().snippets.find((item) => item.id === id) ?? null;
      if (!target) return null;
      persist(get().snippets.filter((item) => item.id !== id));
      return target;
    },

    restoreSnippet: (snippet) => {
      if (get().snippets.some((item) => item.id === snippet.id)) return;
      persist([snippet, ...get().snippets]);
    },

    duplicateSnippet: (id) => {
      const current = get().snippets;
      const idx = current.findIndex((item) => item.id === id);
      if (idx === -1) return null;
      const { trigger: _ignored, ...rest } = current[idx];
      void _ignored;
      const copy: Snippet = {
        ...rest,
        id: createSnippetId(),
        name: `${rest.name} 副本`,
        updatedAt: Date.now(),
      };
      const next = [...current];
      next.splice(idx + 1, 0, copy);
      persist(next);
      return copy;
    },

    reorderSnippets: (fromId, toId, position = "before") => {
      if (fromId === toId) return;
      const current = get().snippets;
      const fromIndex = current.findIndex((item) => item.id === fromId);
      if (fromIndex === -1 || !current.some((item) => item.id === toId)) return;
      const next = [...current];
      const [moved] = next.splice(fromIndex, 1);
      const targetIndex = next.findIndex((item) => item.id === toId);
      const insertAt = position === "after" ? targetIndex + 1 : targetIndex;
      if (insertAt === fromIndex) return;
      next.splice(insertAt, 0, moved);
      persist(next);
    },

    exportSnippetsJson: () => serializeSnippetsExport(get().snippets),

    importSnippetsJson: (raw) => {
      const incoming = parseImportedSnippets(raw);
      const current = get().snippets;
      const existingIds = new Set(current.map((item) => item.id));
      const merged = incoming.map((item) =>
        existingIds.has(item.id)
          ? { ...item, id: createSnippetId(), updatedAt: Date.now() }
          : item,
      );
      persist([...merged, ...current]);
      return merged.length;
    },
  };
});
