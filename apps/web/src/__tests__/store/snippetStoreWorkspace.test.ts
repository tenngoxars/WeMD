import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useSnippetStore } from "../../store/snippetStore";
import type {
  WorkspaceSnippetBackend,
  WorkspaceSnippetsFile,
} from "../../services/snippets/snippetStorageBackend";

vi.mock("react-hot-toast", () => ({
  default: Object.assign(vi.fn(), {
    success: vi.fn(),
    error: vi.fn(),
    loading: vi.fn(),
    dismiss: vi.fn(),
  }),
}));

const createMemoryBackend = (
  initial: WorkspaceSnippetsFile | null = null,
): WorkspaceSnippetBackend & {
  written: WorkspaceSnippetsFile[];
  setFile: (next: WorkspaceSnippetsFile | null) => void;
} => {
  let file = initial;
  const written: WorkspaceSnippetsFile[] = [];
  return {
    written,
    setFile: (next) => {
      file = next;
    },
    read: vi.fn(async () => file),
    write: vi.fn(async (data) => {
      file = data;
      written.push(data);
    }),
  };
};

describe("useSnippetStore 工作区持久化", () => {
  beforeEach(() => {
    const values = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: vi.fn((key: string) => values.get(key) ?? null),
      setItem: vi.fn((key: string, value: string) => {
        values.set(key, String(value));
      }),
      removeItem: vi.fn((key: string) => {
        values.delete(key);
      }),
      clear: vi.fn(() => {
        values.clear();
      }),
    });
    useSnippetStore.getState().setWorkspaceBackend(null);
    useSnippetStore.setState({
      snippets: [],
      workspaceBackend: null,
      workspaceFileBroken: false,
      hasWorkspaceFile: false,
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("工作区存在 .wemd/snippets.json 时以工作区文件为真源", async () => {
    const backend = createMemoryBackend({
      version: 1,
      snippets: [
        {
          id: "ws-1",
          name: "公司号名片",
          trigger: "corp",
          content: "> 公司号简介",
          updatedAt: 100,
        },
      ],
    });

    useSnippetStore.getState().setWorkspaceBackend(backend);
    await useSnippetStore.getState().loadWorkspaceSnippets();

    const state = useSnippetStore.getState();
    expect(state.hasWorkspaceFile).toBe(true);
    expect(state.snippets).toHaveLength(1);
    expect(state.snippets[0].name).toBe("公司号名片");
  });

  it("空工作区不凭空写盘且不串入浏览器旧缓存，首次新建片段后才写入 .wemd/snippets.json", async () => {
    window.localStorage.setItem(
      "wemd-snippets",
      JSON.stringify([{ id: "old", name: "旧浏览器片段", content: "old" }]),
    );
    const backend = createMemoryBackend(null);
    useSnippetStore.getState().setWorkspaceBackend(backend);
    await useSnippetStore.getState().loadWorkspaceSnippets();

    expect(backend.written).toHaveLength(0);
    expect(useSnippetStore.getState().snippets[0].name).toBe("阅读时长提示");

    const created = useSnippetStore.getState().createSnippet({
      name: "我的二维码",
      trigger: "/qr",
      content: "![二维码](https://img.wemd.app/qr.png)",
    });

    await Promise.resolve();
    expect(backend.written.length).toBe(1);
    expect(backend.written[0].snippets[0].id).toBe(created.id);
    expect(backend.written[0].snippets[0].trigger).toBe("qr");
  });

  it("工作区文件损坏时降级使用本机镜像且不覆盖坏文件，新改动暂存本机镜像", async () => {
    window.localStorage.setItem(
      "wemd-snippets",
      JSON.stringify([
        { id: "local-1", name: "本机片段", content: "abc", updatedAt: 1 },
      ]),
    );
    const writeSpy = vi.fn(async () => undefined);
    const brokenBackend: WorkspaceSnippetBackend = {
      read: vi.fn(async () => {
        throw new Error("Unexpected token");
      }),
      write: writeSpy,
    };

    useSnippetStore.getState().setWorkspaceBackend(brokenBackend);
    await useSnippetStore.getState().loadWorkspaceSnippets();

    expect(useSnippetStore.getState().workspaceFileBroken).toBe(true);
    expect(useSnippetStore.getState().snippets[0].name).toBe("本机片段");

    useSnippetStore
      .getState()
      .createSnippet({ name: "新增片段", content: "def" });
    expect(writeSpy).not.toHaveBeenCalled();
    expect(window.localStorage.getItem("wemd-snippets")).toContain("新增片段");
  });

  it("旧工作区异步读取失败不会污染新切换的工作区", async () => {
    let rejectOld!: (err: Error) => void;
    const oldBackend: WorkspaceSnippetBackend = {
      read: vi.fn(
        () =>
          new Promise<WorkspaceSnippetsFile | null>((_, reject) => {
            rejectOld = reject;
          }),
      ),
      write: vi.fn(async () => undefined),
    };
    const newBackend = createMemoryBackend({
      version: 1,
      snippets: [
        { id: "new-1", name: "新工作区片段", content: "ok", updatedAt: 1 },
      ],
    });

    useSnippetStore.getState().setWorkspaceBackend(oldBackend);
    const oldLoad = useSnippetStore.getState().loadWorkspaceSnippets();

    useSnippetStore.getState().setWorkspaceBackend(newBackend);
    await useSnippetStore.getState().loadWorkspaceSnippets();

    rejectOld(new Error("old failed"));
    await oldLoad;

    const state = useSnippetStore.getState();
    expect(state.workspaceFileBroken).toBe(false);
    expect(state.snippets[0].id).toBe("new-1");
  });

  it("空名称片段重载时回退为未命名片段而不丢失正文", async () => {
    const backend = createMemoryBackend({
      version: 1,
      snippets: [
        { id: "empty-name", name: "   ", content: "重要正文", updatedAt: 1 },
      ],
    });

    useSnippetStore.getState().setWorkspaceBackend(backend);
    await useSnippetStore.getState().loadWorkspaceSnippets();

    expect(useSnippetStore.getState().snippets).toHaveLength(1);
    expect(useSnippetStore.getState().snippets[0].name).toBe("未命名片段");
    expect(useSnippetStore.getState().snippets[0].content).toBe("重要正文");
  });

  it("支持删除撤销与 JSON 导出导入合并", () => {
    const store = useSnippetStore.getState();
    const created = store.createSnippet({
      name: "分割线",
      content: "---",
    });

    const removed = useSnippetStore.getState().deleteSnippet(created.id);
    expect(removed?.id).toBe(created.id);
    expect(useSnippetStore.getState().snippets).toHaveLength(0);

    useSnippetStore.getState().restoreSnippet(removed!);
    expect(useSnippetStore.getState().snippets).toHaveLength(1);

    const exported = useSnippetStore.getState().exportSnippetsJson();
    const importedCount = useSnippetStore
      .getState()
      .importSnippetsJson(exported);
    expect(importedCount).toBe(1);
    expect(useSnippetStore.getState().snippets).toHaveLength(2);
  });

  it("支持拖拽重排顺序并持久化到工作区", async () => {
    const backend = createMemoryBackend(null);
    useSnippetStore.getState().setWorkspaceBackend(backend);
    await useSnippetStore.getState().loadWorkspaceSnippets();

    const a = useSnippetStore
      .getState()
      .createSnippet({ name: "A", content: "1" });
    const b = useSnippetStore
      .getState()
      .createSnippet({ name: "B", content: "2" });
    const c = useSnippetStore
      .getState()
      .createSnippet({ name: "C", content: "3" });
    // createSnippet 插在顶部，当前顺序为 C, B, A, ...
    useSnippetStore.getState().reorderSnippets(a.id, c.id, "before");
    const ids = useSnippetStore
      .getState()
      .snippets.slice(0, 3)
      .map((s) => s.id);
    expect(ids).toEqual([a.id, c.id, b.id]);
  });
});
