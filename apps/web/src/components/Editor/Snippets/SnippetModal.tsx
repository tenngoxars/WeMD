import { useEffect, useMemo, useRef, useState } from "react";
import {
  Copy,
  CornerDownLeft,
  Download,
  ImagePlus,
  Loader2,
  MoreHorizontal,
  Plus,
  Trash2,
  Upload,
} from "lucide-react";
import toast from "react-hot-toast";
import { Modal } from "../../common/Modal";
import { useSnippetStore } from "../../../store/snippetStore";
import { useThemeStore } from "../../../store/themeStore";
import type { Snippet } from "../../../services/snippets/snippetTypes";
import { SnippetPreview } from "./SnippetPreview";
import { SnippetSidebar } from "./SnippetSidebar";
import { SnippetVarMenu } from "./SnippetVarMenu";
import {
  SnippetCodeEditor,
  type SnippetCodeEditorHandle,
} from "./SnippetCodeEditor";
import { useSnippetImageUpload } from "./useSnippetImageUpload";
import { useClickOutside } from "../../../hooks/useClickOutside";
import "./SnippetModal.css";

export interface SnippetInitialDraft {
  name?: string;
  content?: string;
}

interface SnippetModalProps {
  open: boolean;
  initialSelectedId?: string;
  initialDraft?: SnippetInitialDraft | null;
  onClose: () => void;
  onInsertSnippet: (snippet: Snippet) => void;
}

export function SnippetModal({
  open,
  initialSelectedId,
  initialDraft,
  onClose,
  onInsertSnippet,
}: SnippetModalProps) {
  const snippets = useSnippetStore((s) => s.snippets);
  const workspaceBackend = useSnippetStore((s) => s.workspaceBackend);
  const hasWorkspaceFile = useSnippetStore((s) => s.hasWorkspaceFile);
  const themeName = useThemeStore((s) => s.themeName);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draggingFile, setDraggingFile] = useState(false);
  const [triggerDraft, setTriggerDraft] = useState("");
  const [moreOpen, setMoreOpen] = useState(false);

  const nameInputRef = useRef<HTMLInputElement>(null);
  const codeEditorRef = useRef<SnippetCodeEditorHandle>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const importInputRef = useRef<HTMLInputElement>(null);
  const moreRef = useRef<HTMLDivElement>(null);
  const initializedOpenRef = useRef(false);
  const openRef = useRef(open);
  openRef.current = open;
  const selectedIdRef = useRef<string | null>(selectedId);
  selectedIdRef.current = selectedId;

  // 懒加载条件下关闭会直接卸载组件，需显式归位 openRef 避免在途上传误判仍处于打开态
  useEffect(
    () => () => {
      openRef.current = false;
    },
    [],
  );

  const { uploadingImage, uploadSnippetImage } = useSnippetImageUpload({
    openRef,
    selectedIdRef,
    codeEditorRef,
  });

  const activeSnippet = useMemo(
    () => snippets.find((item) => item.id === selectedId) ?? null,
    [snippets, selectedId],
  );

  useEffect(() => {
    if (!open) {
      initializedOpenRef.current = false;
      setDraggingFile(false);
      setMoreOpen(false);
      return;
    }
    if (initializedOpenRef.current) return;
    initializedOpenRef.current = true;

    if (initialDraft) {
      const created = useSnippetStore.getState().createSnippet({
        name: initialDraft.name?.trim() || "新片段",
        content: initialDraft.content ?? "",
      });
      setSelectedId(created.id);
      requestAnimationFrame(() => {
        nameInputRef.current?.focus();
        nameInputRef.current?.select();
      });
      return;
    }

    const hit =
      initialSelectedId && snippets.some((s) => s.id === initialSelectedId);
    setSelectedId(hit ? initialSelectedId : (snippets[0]?.id ?? null));
    requestAnimationFrame(() => codeEditorRef.current?.focus());
  }, [open, initialDraft, initialSelectedId, snippets]);

  useEffect(() => {
    if (open && (!selectedId || !snippets.some((s) => s.id === selectedId))) {
      setSelectedId(snippets[0]?.id ?? null);
    }
  }, [open, selectedId, snippets]);

  useEffect(() => {
    setTriggerDraft(activeSnippet?.trigger ?? "");
  }, [activeSnippet?.id, activeSnippet?.trigger]);

  useClickOutside(moreRef, moreOpen, () => setMoreOpen(false));

  const handleCreate = () => {
    const created = useSnippetStore
      .getState()
      .createSnippet({ name: "未命名片段", content: "" });
    setSelectedId(created.id);
    requestAnimationFrame(() => {
      nameInputRef.current?.focus();
      nameInputRef.current?.select();
    });
  };

  const handleDelete = () => {
    if (!activeSnippet) return;
    const removed = useSnippetStore.getState().deleteSnippet(activeSnippet.id);
    if (!removed) return;
    toast(
      (t) => (
        <span className="snippet-undo-toast">
          <span>已删除「{removed.name}」</span>
          <button
            type="button"
            className="snippet-undo-btn"
            onClick={() => {
              useSnippetStore.getState().restoreSnippet(removed);
              setSelectedId(removed.id);
              toast.dismiss(t.id);
            }}
          >
            撤销
          </button>
        </span>
      ),
      { duration: 4000 },
    );
  };

  const handleDuplicate = () => {
    if (!activeSnippet) return;
    const copy = useSnippetStore.getState().duplicateSnippet(activeSnippet.id);
    if (copy) {
      setSelectedId(copy.id);
      toast.success("已复制片段");
    }
  };

  const handleInsertCurrent = () => {
    if (!activeSnippet?.content.trim()) return;
    onInsertSnippet(activeSnippet);
    onClose();
  };

  const handleExport = () => {
    const blob = new Blob([useSnippetStore.getState().exportSnippetsJson()], {
      type: "application/json;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `wemd-snippets-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
    toast.success("已导出片段文件");
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const count = useSnippetStore
        .getState()
        .importSnippetsJson(await file.text());
      toast.success(`已导入 ${count} 条片段`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "导入失败");
    }
  };

  const storageLabel = workspaceBackend
    ? hasWorkspaceFile
      ? "工作区已同步"
      : "随工作区保存"
    : "保存在当前浏览器";

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="内容片段"
      description="行首输入 / 快捷插入 · 改动自动保存"
      className="snippet-modal"
      bodyClassName="snippet-modal-body"
    >
      <div
        className="snippet-shell"
        onKeyDown={(e) => {
          if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
            e.preventDefault();
            handleInsertCurrent();
          }
        }}
      >
        <div className="snippet-left-col">
          <SnippetSidebar
            snippets={snippets}
            selectedId={activeSnippet?.id ?? null}
            onSelect={setSelectedId}
            onCreate={handleCreate}
            onReorder={(a, b, pos) =>
              useSnippetStore.getState().reorderSnippets(a, b, pos)
            }
          />

          <div className="snippet-left-footer">
            <span
              className="snippet-storage-status"
              title={
                workspaceBackend
                  ? "片段随当前工作区保存在 .wemd/snippets.json"
                  : "片段保存在当前浏览器 localStorage"
              }
            >
              <span
                className={`snippet-storage-dot${workspaceBackend && hasWorkspaceFile ? " is-synced" : ""}`}
                aria-hidden="true"
              />
              <span>{storageLabel}</span>
            </span>

            <div className="snippet-more-wrap" ref={moreRef}>
              <button
                type="button"
                className="snippet-icon-action"
                aria-label="导入与导出片段"
                title="导入与导出片段"
                aria-expanded={moreOpen}
                onClick={() => setMoreOpen((v) => !v)}
              >
                <MoreHorizontal size={15} />
              </button>
              {moreOpen && (
                <div className="snippet-popover snippet-more-menu">
                  <button
                    type="button"
                    className="snippet-more-item"
                    onClick={() => {
                      setMoreOpen(false);
                      importInputRef.current?.click();
                    }}
                  >
                    <Upload size={13} />
                    <span>导入片段</span>
                  </button>
                  <button
                    type="button"
                    className="snippet-more-item"
                    disabled={snippets.length === 0}
                    onClick={() => {
                      setMoreOpen(false);
                      handleExport();
                    }}
                  >
                    <Download size={13} />
                    <span>导出片段</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="snippet-main-col">
          {!activeSnippet ? (
            <div className="snippet-empty-stage">
              <p>选择左侧片段，或创建你的第一条内容片段</p>
              <button
                type="button"
                className="snippet-btn-primary"
                onClick={handleCreate}
              >
                <Plus size={14} />
                <span>新建片段</span>
              </button>
            </div>
          ) : (
            <>
              <div className="snippet-doc-header">
                <div className="snippet-title-group">
                  <input
                    ref={nameInputRef}
                    type="text"
                    className="snippet-title-input"
                    value={activeSnippet.name}
                    placeholder="片段名称"
                    aria-label="片段名称"
                    onChange={(e) =>
                      useSnippetStore
                        .getState()
                        .updateSnippet(activeSnippet.id, {
                          name: e.target.value,
                        })
                    }
                    onBlur={(e) => {
                      if (!e.target.value.trim()) {
                        useSnippetStore
                          .getState()
                          .updateSnippet(activeSnippet.id, {
                            name: "未命名片段",
                          });
                      }
                    }}
                  />
                  <label
                    className="snippet-trigger-inline"
                    title="在编辑器行首输入 /短码 快速检索"
                  >
                    <span className="snippet-trigger-slash">/</span>
                    <input
                      type="text"
                      value={triggerDraft}
                      placeholder="短码"
                      aria-label="快捷短码"
                      onChange={(e) => {
                        setTriggerDraft(e.target.value);
                        useSnippetStore
                          .getState()
                          .updateSnippet(activeSnippet.id, {
                            trigger: e.target.value,
                          });
                      }}
                    />
                  </label>
                </div>

                <div className="snippet-doc-actions">
                  <span className="snippet-theme-pill">
                    {themeName || "默认主题"}
                  </span>
                  <button
                    type="button"
                    className="snippet-icon-action"
                    onClick={handleDuplicate}
                    aria-label="复制片段"
                    title="复制片段"
                  >
                    <Copy size={14} />
                  </button>
                  <button
                    type="button"
                    className="snippet-icon-action is-danger"
                    onClick={handleDelete}
                    aria-label="删除片段"
                    title="删除片段"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>

              <div className="snippet-split-body">
                <div
                  className={`snippet-editor-surface${draggingFile ? " is-dragging" : ""}`}
                  onDragOver={(e) => {
                    if (!e.dataTransfer.types.includes("Files")) return;
                    e.preventDefault();
                    setDraggingFile(true);
                  }}
                  onDragLeave={(e) => {
                    if (
                      !e.currentTarget.contains(e.relatedTarget as Node | null)
                    ) {
                      setDraggingFile(false);
                    }
                  }}
                  onDrop={(e) => {
                    if (!e.dataTransfer.types.includes("Files")) return;
                    e.preventDefault();
                    setDraggingFile(false);
                    const file = e.dataTransfer.files?.[0];
                    if (file) void uploadSnippetImage(activeSnippet.id, file);
                  }}
                >
                  <SnippetCodeEditor
                    ref={codeEditorRef}
                    snippetId={activeSnippet.id}
                    value={activeSnippet.content}
                    onChange={(content) =>
                      useSnippetStore
                        .getState()
                        .updateSnippet(activeSnippet.id, { content })
                    }
                    onUploadImage={(file) =>
                      void uploadSnippetImage(activeSnippet.id, file)
                    }
                  />
                  {draggingFile && (
                    <div className="snippet-drop-overlay">
                      松开上传图片到当前片段
                    </div>
                  )}
                </div>

                <div className="snippet-preview-pane" aria-label="实时排版预览">
                  <SnippetPreview content={activeSnippet.content} />
                </div>
              </div>

              <div className="snippet-main-footer">
                <div className="snippet-footer-tools">
                  <button
                    type="button"
                    className="snippet-micro-btn"
                    disabled={uploadingImage}
                    onClick={() => imageInputRef.current?.click()}
                    title="上传图片并插入当前片段"
                  >
                    {uploadingImage ? (
                      <Loader2 size={13} className="spinning" />
                    ) : (
                      <ImagePlus size={13} />
                    )}
                    <span>上传图片</span>
                  </button>
                  <span className="snippet-micro-sep" aria-hidden="true" />
                  <SnippetVarMenu
                    onInsertToken={(token) =>
                      codeEditorRef.current?.insertAtCursor(token)
                    }
                  />
                </div>

                <div className="snippet-footer-actions">
                  <button
                    type="button"
                    className="snippet-btn-secondary"
                    onClick={onClose}
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    className="snippet-btn-primary"
                    disabled={!activeSnippet.content.trim()}
                    onClick={handleInsertCurrent}
                  >
                    <span>插入正文</span>
                    <CornerDownLeft size={13} aria-hidden="true" />
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      <input
        ref={imageInputRef}
        type="file"
        accept="image/*"
        style={{ display: "none" }}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file && activeSnippet)
            void uploadSnippetImage(activeSnippet.id, file);
        }}
      />
      <input
        ref={importInputRef}
        type="file"
        accept="application/json,.json"
        style={{ display: "none" }}
        onChange={handleImportFile}
      />
    </Modal>
  );
}
