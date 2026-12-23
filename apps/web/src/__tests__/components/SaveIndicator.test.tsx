import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SaveIndicator } from "../../components/Editor/SaveIndicator";

const mocks = vi.hoisted(() => {
  const storageContext = {
    type: "indexeddb" as "indexeddb" | "filesystem",
  };
  const fileStoreState = {
    lastSavedAt: null as Date | null,
    isDirty: false,
    isSaving: false,
    currentFile: null as { name: string; path: string } | null,
  };
  const editorStoreState = {
    lastAutoSavedAt: null as Date | null,
    isEditing: false,
    setLastAutoSavedAt: vi.fn(),
    markdown: "",
  };
  return { storageContext, fileStoreState, editorStoreState };
});

vi.mock("../../storage/StorageContext", () => ({
  useStorageContext: () => mocks.storageContext,
}));

vi.mock("../../store/fileStore", () => ({
  useFileStore: (selector: (s: typeof mocks.fileStoreState) => unknown) =>
    selector(mocks.fileStoreState),
}));

vi.mock("../../store/editorStore", () => ({
  useEditorStore: (selector: (s: typeof mocks.editorStoreState) => unknown) =>
    selector(mocks.editorStoreState),
}));

const setDesktop = (enabled: boolean) => {
  if (enabled) {
    Object.defineProperty(window, "wemdDesktop", {
      value: { platform: "win32" },
      configurable: true,
    });
  } else {
    Reflect.deleteProperty(window, "wemdDesktop");
  }
};

describe("SaveIndicator", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    mocks.storageContext.type = "indexeddb";
    mocks.fileStoreState.lastSavedAt = null;
    mocks.fileStoreState.isDirty = false;
    mocks.fileStoreState.isSaving = false;
    mocks.fileStoreState.currentFile = null;
    mocks.editorStoreState.lastAutoSavedAt = null;
    mocks.editorStoreState.isEditing = false;
    mocks.editorStoreState.markdown = "";
    setDesktop(false);
  });

  afterEach(() => {
    vi.useRealTimers();
    setDesktop(false);
  });

  it("桌面端未建档且正文为空时显示未新建文章，不会假报刚刚保存", () => {
    setDesktop(true);
    mocks.editorStoreState.isEditing = true;
    mocks.editorStoreState.markdown = "";

    render(<SaveIndicator />);
    expect(screen.getByText("未新建文章")).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(mocks.editorStoreState.setLastAutoSavedAt).not.toHaveBeenCalled();
    expect(screen.queryByText("刚刚保存")).not.toBeInTheDocument();
  });

  it("桌面端未建档但已有草稿正文时显示未保存（草稿），2 秒后不假报已保存", () => {
    setDesktop(true);
    mocks.editorStoreState.isEditing = true;
    mocks.editorStoreState.markdown = "# 未保存草稿";

    render(<SaveIndicator />);
    expect(screen.getByText("未保存（草稿）")).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(mocks.editorStoreState.setLastAutoSavedAt).not.toHaveBeenCalled();
    expect(screen.getByText("未保存（草稿）")).toBeInTheDocument();
  });

  it("Web 本地文件夹模式空目录未建档输入草稿时不假报已保存", () => {
    mocks.storageContext.type = "filesystem";
    mocks.editorStoreState.isEditing = true;
    mocks.editorStoreState.markdown = "草稿内容";

    render(<SaveIndicator />);
    expect(screen.getByText("未保存（草稿）")).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(mocks.editorStoreState.setLastAutoSavedAt).not.toHaveBeenCalled();
  });

  it("桌面端绑定文件并落盘后正常显示刚刚保存", () => {
    setDesktop(true);
    mocks.fileStoreState.currentFile = { name: "测试.md", path: "/ws/测试.md" };
    mocks.fileStoreState.lastSavedAt = new Date();

    render(<SaveIndicator />);
    expect(screen.getByText("刚刚保存")).toBeInTheDocument();
  });

  it("Web 浏览器存储模式保持 2 秒自动保存时间更新", () => {
    mocks.storageContext.type = "indexeddb";
    mocks.editorStoreState.isEditing = true;
    mocks.editorStoreState.markdown = "# 浏览器存储文章";

    render(<SaveIndicator />);
    expect(screen.getByText("编辑中")).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(mocks.editorStoreState.setLastAutoSavedAt).toHaveBeenCalledTimes(1);
  });
});
