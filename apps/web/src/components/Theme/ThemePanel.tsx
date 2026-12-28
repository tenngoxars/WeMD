import { useEffect, useMemo, useState, useRef, useCallback } from "react";
import toast from "react-hot-toast";
import { useEditorStore } from "../../store/editorStore";
import { useThemeStore } from "../../store/themeStore";
import { isThemeSelectable } from "../../store/themes/builtInThemes";
import { useHistoryStore } from "../../store/historyStore";
import { useUITheme } from "../../hooks/useUITheme";
import { platformActions } from "../../lib/platformAdapter";
import {
  type DesignerInspectTarget,
  type DesignerSectionId,
  type DesignerVariables,
  defaultVariables,
  normalizeDesignerVariables,
} from "./ThemeDesigner";
import type { ElementsBlockId, HeadingLevel } from "./ThemeDesigner/types";
import { generateCSS } from "./ThemeDesigner/generateCSS";
import type {
  PreviewColorScheme,
  PreviewViewportMode,
} from "./ThemeLivePreview";
import { ThemePanelView } from "./ThemePanelView";
import "./ThemePanel.css";

interface ThemePanelProps {
  open: boolean;
  onClose: () => void;
}

type PendingNavigation =
  | { type: "select"; themeId: string }
  | { type: "create" }
  | { type: "import" }
  | { type: "close" }
  | null;

const areDesignerVariablesEqual = (
  a?: DesignerVariables,
  b?: DesignerVariables,
) => {
  if (!a && !b) return true;
  if (!a || !b) return false;
  return JSON.stringify(a) === JSON.stringify(b);
};

export function ThemePanel({ open, onClose }: ThemePanelProps) {
  const theme = useThemeStore((state) => state.themeId);
  const defaultThemeId = useThemeStore((state) => state.defaultThemeId);
  const selectTheme = useThemeStore((state) => state.selectTheme);
  const setDefaultTheme = useThemeStore((state) => state.setDefaultTheme);
  const createTheme = useThemeStore((state) => state.createTheme);
  const updateTheme = useThemeStore((state) => state.updateTheme);
  const deleteTheme = useThemeStore((state) => state.deleteTheme);
  const duplicateTheme = useThemeStore((state) => state.duplicateTheme);
  const getAllThemes = useThemeStore((state) => state.getAllThemes);
  const exportTheme = useThemeStore((state) => state.exportTheme);
  const exportThemeCSS = useThemeStore((state) => state.exportThemeCSS);
  const importTheme = useThemeStore((state) => state.importTheme);
  const customThemesFromStore = useThemeStore((state) => state.customThemes);
  const workspaceBackend = useThemeStore((state) => state.workspaceBackend);
  const workspaceFileBroken = useThemeStore(
    (state) => state.workspaceFileBroken,
  );
  const uiTheme = useUITheme((state) => state.theme);

  const storageHint =
    workspaceBackend && !workspaceFileBroken
      ? "保存在当前本地文件夹，换浏览器或设备打开同一文件夹即可继续使用"
      : workspaceFileBroken
        ? "本地文件夹中的主题文件无法读取，本次保存仅留在本机"
        : "保存在当前浏览器，启用本地文件夹后会随文件夹一起保存";

  const persistSnapshot = useHistoryStore(
    (state) => state.persistActiveSnapshot,
  );
  // 快照写入失败已由 historyDb 提示；主题本身已生效，弹窗流程照常走完，避免重复创建主题
  const persistActiveSnapshot = async (
    data: Parameters<typeof persistSnapshot>[0],
  ) => {
    try {
      await persistSnapshot(data);
    } catch {
      // 已提示
    }
  };

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const exportMenuRef = useRef<HTMLDivElement | null>(null);
  const inspectTokenRef = useRef(0);

  const allThemes = useMemo(
    () => [
      ...getAllThemes().filter((item) => item.isBuiltIn),
      ...customThemesFromStore,
    ],
    [getAllThemes, customThemesFromStore],
  );

  const [selectedThemeId, setSelectedThemeId] = useState<string>("");
  const [nameInput, setNameInput] = useState("");
  const [cssInput, setCssInput] = useState("");
  const [visualCss, setVisualCss] = useState("");
  const [designerVariables, setDesignerVariables] = useState<
    DesignerVariables | undefined
  >(undefined);
  const [isCreating, setIsCreating] = useState(false);
  const [creationStep, setCreationStep] = useState<"select-mode" | "editing">(
    "select-mode",
  );
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [showConvertConfirm, setShowConvertConfirm] = useState(false);
  const [pendingNav, setPendingNav] = useState<PendingNavigation>(null);
  const [editorMode, setEditorMode] = useState<"visual" | "css">("visual");
  const [originalName, setOriginalName] = useState("");
  const [originalCss, setOriginalCss] = useState("");
  const [originalDesignerVariables, setOriginalDesignerVariables] = useState<
    DesignerVariables | undefined
  >(undefined);
  const [useCurrentArticle, setUseCurrentArticle] = useState(true);
  const [viewportMode, setViewportMode] =
    useState<PreviewViewportMode>("desktop");
  const [colorScheme, setColorScheme] = useState<PreviewColorScheme>(() =>
    uiTheme === "dark" ? "dark" : "light",
  );
  const [inspectTarget, setInspectTarget] =
    useState<DesignerInspectTarget | null>(null);

  const selectedTheme = allThemes.find((item) => item.id === selectedThemeId);
  const isCustomTheme = Boolean(selectedTheme && !selectedTheme.isBuiltIn);

  useEffect(() => {
    setExportMenuOpen(false);
  }, [selectedThemeId, isCustomTheme]);

  useEffect(() => {
    if (!open) {
      setExportMenuOpen(false);
      setPendingNav(null);
      setShowConvertConfirm(false);
    }
  }, [open]);

  const isVisualCustom =
    isCustomTheme && selectedTheme?.editorMode === "visual";
  const hasDesignerChanges =
    isVisualCustom &&
    !areDesignerVariablesEqual(designerVariables, originalDesignerVariables);
  const hasChanges = Boolean(
    isCustomTheme &&
      (nameInput !== originalName ||
        cssInput !== originalCss ||
        hasDesignerChanges),
  );
  const hasUnsavedDraft = Boolean(
    hasChanges ||
      (isCreating &&
        creationStep === "editing" &&
        (nameInput.trim().length > 0 ||
          (editorMode === "css" && cssInput.trim().length > 0) ||
          (editorMode === "visual" &&
            !areDesignerVariablesEqual(designerVariables, defaultVariables)))),
  );

  const hydrateEditor = useCallback(
    (target: (typeof allThemes)[number] | undefined) => {
      if (!target) {
        setEditorMode("css");
        setDesignerVariables(undefined);
        setOriginalDesignerVariables(undefined);
        setOriginalName("");
        setOriginalCss("");
      } else {
        setSelectedThemeId(target.id);
        setNameInput(target.name);
        setCssInput(target.css);
        setEditorMode(target.editorMode || "css");
        const nextVars =
          target.editorMode === "visual"
            ? normalizeDesignerVariables(target.designerVariables)
            : undefined;
        setDesignerVariables(nextVars);
        setOriginalDesignerVariables(nextVars);
        setOriginalName(target.name);
        setOriginalCss(target.css);
      }
      setVisualCss("");
      setIsCreating(false);
      setCreationStep("select-mode");
      setShowDeleteConfirm(false);
      setShowConvertConfirm(false);
      setInspectTarget(null);
    },
    [],
  );

  const prevOpenRef = useRef(false);
  useEffect(() => {
    const wasOpen = prevOpenRef.current;
    prevOpenRef.current = open;

    if (open && !wasOpen) {
      setColorScheme(uiTheme === "dark" ? "dark" : "light");
      hydrateEditor(allThemes.find((item) => item.id === theme));
      setPendingNav(null);
    }
  }, [open, theme, allThemes, uiTheme, hydrateEditor]);

  const applySelectTheme = useCallback(
    (themeId: string) => {
      const target = allThemes.find((item) => item.id === themeId);
      if (target) hydrateEditor(target);
    },
    [allThemes, hydrateEditor],
  );

  const applyCreateNew = useCallback(() => {
    setIsCreating(true);
    setCreationStep("select-mode");
    setSelectedThemeId("");
    setNameInput("");
    setCssInput("");
    setVisualCss("");
    setDesignerVariables(undefined);
    setOriginalDesignerVariables(undefined);
    setShowDeleteConfirm(false);
    setShowConvertConfirm(false);
    setInspectTarget(null);
  }, []);

  const handleSelectTheme = (themeId: string) => {
    if (themeId === selectedThemeId && !isCreating) return;
    if (hasUnsavedDraft) {
      setPendingNav({ type: "select", themeId });
      return;
    }
    applySelectTheme(themeId);
  };

  const handleCreateNew = () => {
    if (hasUnsavedDraft) {
      setPendingNav({ type: "create" });
      return;
    }
    applyCreateNew();
  };

  const handleRequestImport = () => {
    if (hasUnsavedDraft) {
      setPendingNav({ type: "import" });
      return;
    }
    fileInputRef.current?.click();
  };

  const handleRequestClose = () => {
    if (hasUnsavedDraft) {
      setPendingNav({ type: "close" });
      return;
    }
    onClose();
  };

  const executePendingNav = (nav: PendingNavigation) => {
    setPendingNav(null);
    if (!nav) return;
    if (nav.type === "select") {
      applySelectTheme(nav.themeId);
    } else if (nav.type === "create") {
      applyCreateNew();
    } else if (nav.type === "import") {
      fileInputRef.current?.click();
    } else if (nav.type === "close") {
      onClose();
    }
  };

  const handleSelectCreationMode = (mode: "visual" | "css") => {
    setEditorMode(mode);
    if (mode === "visual") {
      const normalized = normalizeDesignerVariables(defaultVariables);
      setDesignerVariables(normalized);
      setVisualCss(generateCSS(normalized));
      setCssInput(generateCSS(normalized));
    }
    setCreationStep("editing");
  };

  const handleVisualCssChange = (nextCss: string) => {
    setVisualCss(nextCss);
    setCssInput(nextCss);
  };

  const handleVariablesChange = (vars: DesignerVariables) => {
    setDesignerVariables(normalizeDesignerVariables(vars));
  };

  const handleCssInputChange = (value: string) => {
    setCssInput(value);
  };

  const handleInspectElement = useCallback(
    (
      section: DesignerSectionId,
      blockId?: ElementsBlockId,
      headingLevel?: HeadingLevel,
    ) => {
      inspectTokenRef.current += 1;
      setInspectTarget({
        section,
        blockId,
        headingLevel,
        token: inspectTokenRef.current,
      });
    },
    [],
  );

  useEffect(() => {
    if (!exportMenuOpen) return;

    const handleOutsideClick = (event: MouseEvent) => {
      if (
        exportMenuRef.current &&
        !exportMenuRef.current.contains(event.target as Node)
      ) {
        setExportMenuOpen(false);
      }
    };

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setExportMenuOpen(false);
      }
    };

    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("keydown", handleEscape);

    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [exportMenuOpen]);

  const handleSave = async (): Promise<boolean> => {
    if (isCreating) {
      const cssToSave =
        editorMode === "visual" ? visualCss || cssInput : cssInput;
      if (!nameInput.trim() || !cssToSave.trim()) {
        toast.error("无法保存：主题名称或样式内容不能为空");
        return false;
      }
      const newTheme = createTheme(
        nameInput,
        editorMode,
        cssToSave,
        editorMode === "visual" ? designerVariables : undefined,
      );
      selectTheme(newTheme.id);

      if (platformActions.shouldPersistHistory()) {
        const state = useEditorStore.getState();
        await persistActiveSnapshot({
          markdown: state.markdown,
          theme: newTheme.id,
          customCSS: "",
          themeName: newTheme.name,
        });
      }

      setSelectedThemeId(newTheme.id);
      setNameInput(newTheme.name);
      setCssInput(cssToSave);
      setOriginalName(newTheme.name);
      setOriginalCss(cssToSave);
      setOriginalDesignerVariables(
        editorMode === "visual" ? designerVariables : undefined,
      );
      setIsCreating(false);
      toast.success("主题创建成功");
      return true;
    }

    if (isCustomTheme) {
      const isVisualMode =
        selectedTheme?.editorMode === "visual" && designerVariables;
      const cssToSave = isVisualMode
        ? generateCSS(designerVariables)
        : cssInput;

      if (!nameInput.trim() || !cssToSave.trim()) {
        toast.error("无法保存更改：主题名称或内容不能为空");
        return false;
      }

      const trimmedName = nameInput.trim() || "未命名主题";
      const updates: {
        name: string;
        css: string;
        designerVariables?: DesignerVariables;
      } = {
        name: trimmedName,
        css: cssToSave,
      };
      if (isVisualMode) {
        updates.designerVariables = designerVariables;
      }
      updateTheme(selectedThemeId, updates);

      if (platformActions.shouldPersistHistory()) {
        const editorState = useEditorStore.getState();
        const themeState = useThemeStore.getState();
        if (themeState.themeId === selectedThemeId) {
          await persistActiveSnapshot({
            markdown: editorState.markdown,
            theme: selectedThemeId,
            customCSS: "",
            themeName: trimmedName,
          });
        }
      }

      setNameInput(trimmedName);
      setOriginalName(trimmedName);
      setOriginalCss(cssToSave);
      setCssInput(cssToSave);
      setOriginalDesignerVariables(
        isVisualMode ? designerVariables : undefined,
      );
      toast.success("主题已保存");
      return true;
    }

    return true;
  };

  const handleApply = async () => {
    if (isCustomTheme && hasChanges) {
      const saved = await handleSave();
      if (!saved) return;
    }

    selectTheme(selectedThemeId);
    if (platformActions.shouldPersistHistory()) {
      const state = useEditorStore.getState();
      await persistActiveSnapshot({
        markdown: state.markdown,
        theme: selectedThemeId,
        customCSS: "",
        themeName: nameInput.trim() || selectedTheme?.name || "默认主题",
      });
    }
    onClose();
  };

  const handleConfirmSaveAndContinue = async () => {
    const saved = await handleSave();
    if (!saved) return;
    executePendingNav(pendingNav);
  };

  const handleConvertToCss = () => {
    if (!isVisualCustom || !selectedTheme) return;
    const finalCss = designerVariables
      ? generateCSS(designerVariables)
      : visualCss || cssInput;
    const trimmedName = nameInput.trim() || selectedTheme.name;

    updateTheme(selectedThemeId, {
      name: trimmedName,
      css: finalCss,
      editorMode: "css",
      designerVariables: undefined,
    });

    setEditorMode("css");
    setNameInput(trimmedName);
    setCssInput(finalCss);
    setVisualCss("");
    setDesignerVariables(undefined);
    setOriginalName(trimmedName);
    setOriginalCss(finalCss);
    setOriginalDesignerVariables(undefined);
    setShowConvertConfirm(false);
    setInspectTarget(null);
    toast.success("已转换为纯 CSS 主题，可自由编辑全部样式");
  };

  const handleDeleteClick = () => {
    if (!isCustomTheme) return;
    setShowDeleteConfirm(true);
  };

  const handleConfirmDelete = () => {
    if (!isCustomTheme) return;
    deleteTheme(selectedThemeId);
    const fallbackId =
      useThemeStore.getState?.()?.getDefaultTheme?.().id ?? "default";
    selectTheme(fallbackId);
    applySelectTheme(fallbackId);
    setShowDeleteConfirm(false);
    toast.success("主题已删除");
  };

  const handleToggleDefault = () => {
    if (!selectedTheme) return;
    if (defaultThemeId === selectedTheme.id) {
      setDefaultTheme(null);
      toast.success("已取消默认主题");
      return;
    }
    setDefaultTheme(selectedTheme.id);
    toast.success(`已将「${selectedTheme.name}」设为默认主题`);
  };

  const handleDuplicate = () => {
    if (!selectedTheme) return;
    const duplicated = duplicateTheme(
      selectedThemeId,
      `${selectedTheme.name} (副本)`,
    );
    applySelectTheme(duplicated.id);
    toast.success("主题已复制");
  };

  const handleCancelCreate = () => {
    setIsCreating(false);
    if (theme) {
      applySelectTheme(theme);
    }
  };

  const handleImportThemeFile = async (file: File) => {
    const prevIds = new Set(customThemesFromStore.map((t) => t.id));
    const success = await importTheme(file);
    if (success) {
      toast.success("主题导入成功");
      // 若 store 是真实状态，选中最新导入的主题方便立刻预览编辑
      const nextThemes = useThemeStore.getState?.()?.customThemes ?? [];
      const imported = nextThemes.find((t) => !prevIds.has(t.id));
      if (imported) hydrateEditor(imported);
    } else {
      toast.error("导入失败，请检查 JSON 或 CSS 文件格式");
    }
  };

  const builtInThemes = allThemes.filter(
    (item) => item.isBuiltIn && isThemeSelectable(item),
  );
  const customThemes = allThemes.filter((item) => !item.isBuiltIn);
  const isVisualEditing =
    (isCreating && editorMode === "visual") ||
    (!isCreating && isCustomTheme && selectedTheme?.editorMode === "visual");
  const previewCss = isVisualEditing ? visualCss || cssInput : cssInput;
  const canSave = Boolean(
    nameInput.trim() &&
      (editorMode === "visual"
        ? visualCss.trim() || cssInput.trim()
        : cssInput.trim()),
  );

  return (
    <ThemePanelView
      open={open}
      onClose={handleRequestClose}
      fileInputRef={fileInputRef}
      builtInThemes={builtInThemes}
      customThemes={customThemes}
      selectedTheme={selectedTheme}
      selectedThemeId={selectedThemeId}
      defaultThemeId={defaultThemeId}
      isCustomTheme={isCustomTheme}
      isCreating={isCreating}
      creationStep={creationStep}
      isVisualEditing={Boolean(isVisualEditing)}
      showDeleteConfirm={showDeleteConfirm}
      showConvertConfirm={showConvertConfirm}
      showUnsavedConfirm={Boolean(pendingNav)}
      storageHint={storageHint}
      useCurrentArticle={useCurrentArticle}
      viewportMode={viewportMode}
      colorScheme={colorScheme}
      previewCss={previewCss}
      designerVariables={designerVariables}
      inspectTarget={inspectTarget}
      nameInput={nameInput}
      cssInput={cssInput}
      canSave={canSave}
      hasChanges={hasChanges}
      exportMenuOpen={exportMenuOpen}
      exportMenuRef={exportMenuRef}
      onSelectTheme={handleSelectTheme}
      onCreateNew={handleCreateNew}
      onRequestImport={handleRequestImport}
      onImportThemeFile={handleImportThemeFile}
      onSelectCreationMode={handleSelectCreationMode}
      onSetUseCurrentArticle={setUseCurrentArticle}
      onSetViewportMode={setViewportMode}
      onSetColorScheme={setColorScheme}
      onInspectElement={isVisualEditing ? handleInspectElement : undefined}
      onVisualCssChange={handleVisualCssChange}
      onVariablesChange={handleVariablesChange}
      onNameInputChange={setNameInput}
      onCssInputChange={handleCssInputChange}
      onCloseDeleteConfirm={() => setShowDeleteConfirm(false)}
      onConfirmDelete={handleConfirmDelete}
      onOpenConvertConfirm={() => setShowConvertConfirm(true)}
      onCloseConvertConfirm={() => setShowConvertConfirm(false)}
      onConfirmConvertToCss={handleConvertToCss}
      onDismissUnsaved={() => setPendingNav(null)}
      onDiscardUnsaved={() => executePendingNav(pendingNav)}
      onSaveAndContinueUnsaved={handleConfirmSaveAndContinue}
      onCancelCreate={handleCancelCreate}
      onDuplicate={handleDuplicate}
      onToggleDefault={handleToggleDefault}
      onToggleExportMenu={() => setExportMenuOpen((prev) => !prev)}
      onExportJson={() => {
        exportTheme(selectedThemeId);
        setExportMenuOpen(false);
      }}
      onExportCss={() => {
        exportThemeCSS(selectedThemeId);
        setExportMenuOpen(false);
      }}
      onDeleteClick={handleDeleteClick}
      onSave={handleSave}
      onApply={handleApply}
    />
  );
}
