import {
  ChevronDown,
  Code,
  Copy,
  Download,
  Eye,
  FileCode2,
  FileText,
  Info,
  Monitor,
  Moon,
  Palette,
  Plus,
  Smartphone,
  Star,
  Sun,
  Trash2,
  Upload,
} from "lucide-react";
import type { MutableRefObject } from "react";
import {
  isThemeSelectable,
  type CustomTheme,
} from "../../store/themes/builtInThemes";
import { Modal } from "../common/Modal";
import {
  ThemeDesigner,
  type DesignerInspectTarget,
  type DesignerSectionId,
  type DesignerVariables,
} from "./ThemeDesigner";
import type { ElementsBlockId, HeadingLevel } from "./ThemeDesigner/types";
import {
  ThemeLivePreview,
  type PreviewColorScheme,
  type PreviewViewportMode,
} from "./ThemeLivePreview";
import { CssCodeEditor } from "./CssCodeEditor";
import { ThemePanelOverlays } from "./ThemePanelOverlays";

interface ThemePanelViewProps {
  open: boolean;
  onClose: () => void;
  fileInputRef: MutableRefObject<HTMLInputElement | null>;
  builtInThemes: CustomTheme[];
  customThemes: CustomTheme[];
  selectedTheme: CustomTheme | undefined;
  selectedThemeId: string;
  defaultThemeId: string | null;
  isCustomTheme: boolean;
  isCreating: boolean;
  creationStep: "select-mode" | "editing";
  isVisualEditing: boolean;
  showDeleteConfirm: boolean;
  showConvertConfirm: boolean;
  showUnsavedConfirm: boolean;
  /** 自定义主题当前存放位置说明 */
  storageHint: string;
  useCurrentArticle: boolean;
  viewportMode: PreviewViewportMode;
  colorScheme: PreviewColorScheme;
  previewCss: string;
  designerVariables: DesignerVariables | undefined;
  inspectTarget: DesignerInspectTarget | null;
  nameInput: string;
  cssInput: string;
  canSave: boolean;
  hasChanges: boolean;
  exportMenuOpen: boolean;
  exportMenuRef: MutableRefObject<HTMLDivElement | null>;
  onSelectTheme: (themeId: string) => void;
  onCreateNew: () => void;
  onRequestImport: () => void;
  onImportThemeFile: (file: File) => Promise<void>;
  onSelectCreationMode: (mode: "visual" | "css") => void;
  onSetUseCurrentArticle: (value: boolean) => void;
  onSetViewportMode: (mode: PreviewViewportMode) => void;
  onSetColorScheme: (scheme: PreviewColorScheme) => void;
  onInspectElement?: (
    section: DesignerSectionId,
    blockId?: ElementsBlockId,
    headingLevel?: HeadingLevel,
  ) => void;
  onVisualCssChange: (nextCss: string) => void;
  onVariablesChange: (vars: DesignerVariables) => void;
  onNameInputChange: (value: string) => void;
  onCssInputChange: (value: string) => void;
  onCloseDeleteConfirm: () => void;
  onConfirmDelete: () => void;
  onOpenConvertConfirm: () => void;
  onCloseConvertConfirm: () => void;
  onConfirmConvertToCss: () => void;
  onDismissUnsaved: () => void;
  onDiscardUnsaved: () => void;
  onSaveAndContinueUnsaved: () => void;
  onCancelCreate: () => void;
  onDuplicate: () => void;
  onToggleDefault: () => void;
  onToggleExportMenu: () => void;
  onExportJson: () => void;
  onExportCss: () => void;
  onDeleteClick: () => void;
  onSave: () => void;
  onApply: () => void;
}

export function ThemePanelView({
  open,
  onClose,
  fileInputRef,
  builtInThemes,
  customThemes,
  selectedTheme,
  selectedThemeId,
  defaultThemeId,
  isCustomTheme,
  isCreating,
  creationStep,
  isVisualEditing,
  showDeleteConfirm,
  showConvertConfirm,
  showUnsavedConfirm,
  storageHint,
  useCurrentArticle,
  viewportMode,
  colorScheme,
  previewCss,
  designerVariables,
  inspectTarget,
  nameInput,
  cssInput,
  canSave,
  hasChanges,
  exportMenuOpen,
  exportMenuRef,
  onSelectTheme,
  onCreateNew,
  onRequestImport,
  onImportThemeFile,
  onSelectCreationMode,
  onSetUseCurrentArticle,
  onSetViewportMode,
  onSetColorScheme,
  onInspectElement,
  onVisualCssChange,
  onVariablesChange,
  onNameInputChange,
  onCssInputChange,
  onCloseDeleteConfirm,
  onConfirmDelete,
  onOpenConvertConfirm,
  onCloseConvertConfirm,
  onConfirmConvertToCss,
  onDismissUnsaved,
  onDiscardUnsaved,
  onSaveAndContinueUnsaved,
  onCancelCreate,
  onDuplicate,
  onToggleDefault,
  onToggleExportMenu,
  onExportJson,
  onExportCss,
  onDeleteClick,
  onSave,
  onApply,
}: ThemePanelViewProps) {
  if (!open) return null;

  const canSetDefault = Boolean(
    selectedTheme && isThemeSelectable(selectedTheme),
  );
  const isSelectedDefault = Boolean(
    canSetDefault && selectedTheme && defaultThemeId === selectedTheme.id,
  );
  const defaultActionButton = canSetDefault ? (
    <button
      type="button"
      className={`btn-icon-text ${isSelectedDefault ? "is-default" : ""}`}
      onClick={onToggleDefault}
      title={
        isSelectedDefault
          ? "取消默认主题，恢复新建文章时沿用当前主题"
          : "新建文章或打开无主题标注的 Markdown 时默认使用此主题"
      }
    >
      <Star size={16} fill={isSelectedDefault ? "currentColor" : "none"} />
      {isSelectedDefault ? "取消默认" : "设为默认"}
    </button>
  ) : null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="文章主题"
      description="选择、创建或导入公众号排版主题"
      className="theme-modal"
      bodyClassName="theme-modal-body"
    >
      <div className="theme-body">
        <div className="theme-sidebar">
          <button type="button" className="btn-new-theme" onClick={onCreateNew}>
            <Plus size={16} /> 新建自定义主题
          </button>
          <button
            type="button"
            className="btn-import-theme"
            onClick={onRequestImport}
            title="支持导入 JSON 或 CSS 主题文件"
          >
            <Upload size={16} /> 导入主题
          </button>
          <input
            type="file"
            ref={fileInputRef}
            accept=".json,.css"
            style={{ display: "none" }}
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (file) {
                await onImportThemeFile(file);
                e.target.value = "";
              }
            }}
          />

          <div className="theme-list-scroll">
            {customThemes.length > 0 && (
              <div className="theme-group">
                <div className="theme-group-title">自定义主题</div>
                <p className="theme-storage-hint">{storageHint}</p>
                {customThemes.map((item) => (
                  <button
                    type="button"
                    key={item.id}
                    className={`theme-item ${item.id === selectedThemeId ? "active" : ""}`}
                    onClick={() => onSelectTheme(item.id)}
                  >
                    <span className="theme-item-name">{item.name}</span>
                    {item.id === defaultThemeId && (
                      <span className="theme-default-mark">
                        <Star
                          size={10}
                          fill="currentColor"
                          aria-hidden="true"
                        />
                        默认
                      </span>
                    )}
                  </button>
                ))}
              </div>
            )}

            <div className="theme-group">
              <div className="theme-group-title">内置主题</div>
              {builtInThemes.map((item) => (
                <button
                  type="button"
                  key={item.id}
                  className={`theme-item ${item.id === selectedThemeId ? "active" : ""}`}
                  onClick={() => onSelectTheme(item.id)}
                >
                  <span className="theme-item-name">{item.name}</span>
                  {item.id === defaultThemeId && (
                    <span className="theme-default-mark">
                      <Star size={10} fill="currentColor" aria-hidden="true" />
                      默认
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="theme-editor" style={{ position: "relative" }}>
          <ThemePanelOverlays
            selectedThemeName={selectedTheme?.name}
            showDeleteConfirm={showDeleteConfirm}
            showConvertConfirm={showConvertConfirm}
            showUnsavedConfirm={showUnsavedConfirm}
            canSave={canSave}
            onCloseDeleteConfirm={onCloseDeleteConfirm}
            onConfirmDelete={onConfirmDelete}
            onCloseConvertConfirm={onCloseConvertConfirm}
            onConfirmConvertToCss={onConfirmConvertToCss}
            onDismissUnsaved={onDismissUnsaved}
            onDiscardUnsaved={onDiscardUnsaved}
            onSaveAndContinueUnsaved={onSaveAndContinueUnsaved}
          />

          <div className="theme-form">
            {isCreating && creationStep === "select-mode" && (
              <div className="mode-selection">
                <h3>选择创建方式</h3>
                <div className="mode-cards">
                  <button
                    type="button"
                    className="mode-card"
                    onClick={() => onSelectCreationMode("visual")}
                  >
                    <span className="mode-icon">
                      <Palette size={32} />
                    </span>
                    <span className="mode-title">可视化设计</span>
                    <span className="mode-desc">
                      点选调整主题色、标题与组件，也支持补充自定义 CSS
                    </span>
                    <span className="mode-tag">推荐 · 快速上手</span>
                  </button>
                  <button
                    type="button"
                    className="mode-card"
                    onClick={() => onSelectCreationMode("css")}
                  >
                    <span className="mode-icon">
                      <Code size={32} />
                    </span>
                    <span className="mode-title">手写 CSS</span>
                    <span className="mode-desc">
                      代码高亮编辑器 + 微信兼容检查，完全自由控制
                    </span>
                    <span className="mode-tag">适合高级用户</span>
                  </button>
                </div>
              </div>
            )}

            {(!isCreating || creationStep === "editing") && (
              <>
                <div className="theme-form-preview">
                  <div className="preview-source-toggle">
                    <div className="preview-toggle-group">
                      <button
                        type="button"
                        className={`toggle-btn ${useCurrentArticle ? "active" : ""}`}
                        onClick={() => onSetUseCurrentArticle(true)}
                        title="预览当前正在编辑的文章"
                      >
                        <FileText size={13} />
                        当前文章
                      </button>
                      <button
                        type="button"
                        className={`toggle-btn ${!useCurrentArticle ? "active" : ""}`}
                        onClick={() => onSetUseCurrentArticle(false)}
                        title="预览内置示例内容"
                      >
                        <Eye size={13} />
                        示例内容
                      </button>
                    </div>

                    <div className="preview-toggle-spacer" />

                    <div
                      className="preview-toggle-group"
                      role="group"
                      aria-label="预览宽度"
                    >
                      <button
                        type="button"
                        className={`toggle-btn icon-only ${viewportMode === "mobile" ? "active" : ""}`}
                        onClick={() => onSetViewportMode("mobile")}
                        title="手机端宽度预览 (375px)"
                        aria-label="手机预览"
                      >
                        <Smartphone size={13} />
                      </button>
                      <button
                        type="button"
                        className={`toggle-btn icon-only ${viewportMode === "desktop" ? "active" : ""}`}
                        onClick={() => onSetViewportMode("desktop")}
                        title="桌面端宽度预览"
                        aria-label="桌面预览"
                      >
                        <Monitor size={13} />
                      </button>
                    </div>

                    <div
                      className="preview-toggle-group"
                      role="group"
                      aria-label="预览明暗"
                    >
                      <button
                        type="button"
                        className={`toggle-btn icon-only ${colorScheme === "light" ? "active" : ""}`}
                        onClick={() => onSetColorScheme("light")}
                        title="浅色模式预览"
                        aria-label="浅色预览"
                      >
                        <Sun size={13} />
                      </button>
                      <button
                        type="button"
                        className={`toggle-btn icon-only ${colorScheme === "dark" ? "active" : ""}`}
                        onClick={() => onSetColorScheme("dark")}
                        title="微信深色模式预览"
                        aria-label="深色预览"
                      >
                        <Moon size={13} />
                      </button>
                    </div>
                  </div>

                  {isVisualEditing && (
                    <div className="preview-inspect-hint">
                      点击预览中的标题、引用、代码块等元素，可快速定位对应设置
                    </div>
                  )}

                  <ThemeLivePreview
                    css={previewCss}
                    designerVariables={
                      isVisualEditing ? designerVariables : undefined
                    }
                    useCurrentArticle={useCurrentArticle}
                    viewportMode={viewportMode}
                    colorScheme={colorScheme}
                    onInspectElement={onInspectElement}
                  />
                </div>

                <div className="theme-form-fields">
                  <div className="theme-name-row">
                    <div className="theme-name-input-wrap">
                      <label>主题名称</label>
                      <input
                        value={nameInput}
                        onChange={(e) => onNameInputChange(e.target.value)}
                        placeholder="输入主题名称..."
                        disabled={!isCreating && !isCustomTheme}
                      />
                    </div>
                    {!isCreating &&
                      isCustomTheme &&
                      selectedTheme?.editorMode === "visual" && (
                        <button
                          type="button"
                          className="btn-convert-css"
                          onClick={onOpenConvertConfirm}
                          title="将此可视化主题转为纯 CSS 主题以自由修改全部规则"
                        >
                          <FileCode2 size={13} />
                          <span>转为纯 CSS</span>
                        </button>
                      )}
                  </div>

                  {isVisualEditing && (
                    <div className="visual-designer-container">
                      <ThemeDesigner
                        key={isCreating ? "creating" : selectedThemeId}
                        onCSSChange={onVisualCssChange}
                        onVariablesChange={onVariablesChange}
                        initialVariables={
                          isCreating
                            ? undefined
                            : selectedTheme?.designerVariables
                        }
                        inspectTarget={inspectTarget}
                      />
                    </div>
                  )}

                  {!isVisualEditing && (
                    <div className="css-editor-field-wrapper">
                      <label>CSS 样式</label>
                      <CssCodeEditor
                        value={cssInput}
                        onChange={onCssInputChange}
                        readOnly={!isCreating && !isCustomTheme}
                      />
                    </div>
                  )}

                  {!isCreating && !isCustomTheme && (
                    <p className="info-hint">
                      <Info size={14} strokeWidth={2} aria-hidden="true" />
                      <span>
                        内置主题不可编辑，点击“复制”按钮可以基于此主题创建自定义主题
                      </span>
                    </p>
                  )}
                </div>
              </>
            )}
          </div>

          <div className="theme-actions">
            {isCreating ? (
              <>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={onCancelCreate}
                >
                  取消
                </button>
                <button
                  type="button"
                  className="btn-primary"
                  onClick={onSave}
                  disabled={!canSave}
                >
                  保存为新主题
                </button>
              </>
            ) : isCustomTheme ? (
              <>
                {defaultActionButton}
                <button
                  type="button"
                  className="btn-icon-text"
                  onClick={onDuplicate}
                >
                  <Copy size={16} /> 复制
                </button>
                <div className="theme-export-menu" ref={exportMenuRef}>
                  <button
                    type="button"
                    className="btn-icon-text"
                    onClick={onToggleExportMenu}
                    aria-haspopup="menu"
                    aria-expanded={exportMenuOpen}
                  >
                    <Download size={16} /> 导出 <ChevronDown size={14} />
                  </button>
                  {exportMenuOpen && (
                    <div className="theme-export-dropdown" role="menu">
                      {selectedTheme?.editorMode === "visual" && (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={onExportJson}
                        >
                          <Download size={16} /> JSON（保留可视化配置）
                        </button>
                      )}
                      <button
                        type="button"
                        role="menuitem"
                        onClick={onExportCss}
                      >
                        <Download size={16} /> CSS（通用样式，可重新导入）
                      </button>
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  className="btn-icon-text btn-danger"
                  onClick={onDeleteClick}
                >
                  <Trash2 size={16} /> 删除
                </button>
                <div className="flex-spacer"></div>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={onClose}
                >
                  取消
                </button>
                <button
                  type="button"
                  className="btn-primary"
                  onClick={onSave}
                  disabled={!hasChanges}
                >
                  保存修改
                </button>
                <button type="button" className="btn-primary" onClick={onApply}>
                  应用主题
                </button>
              </>
            ) : (
              <>
                {defaultActionButton}
                <button
                  type="button"
                  className="btn-icon-text"
                  onClick={onDuplicate}
                >
                  <Copy size={16} /> 复制
                </button>
                <div className="flex-spacer"></div>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={onClose}
                >
                  取消
                </button>
                <button type="button" className="btn-primary" onClick={onApply}>
                  应用主题
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
}
