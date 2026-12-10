import { AlertTriangle, FileCode2 } from "lucide-react";

interface ThemePanelOverlaysProps {
  selectedThemeName?: string;
  showDeleteConfirm: boolean;
  showConvertConfirm: boolean;
  showUnsavedConfirm: boolean;
  canSave: boolean;
  onCloseDeleteConfirm: () => void;
  onConfirmDelete: () => void;
  onCloseConvertConfirm: () => void;
  onConfirmConvertToCss: () => void;
  onDismissUnsaved: () => void;
  onDiscardUnsaved: () => void;
  onSaveAndContinueUnsaved: () => void;
}

export function ThemePanelOverlays({
  selectedThemeName,
  showDeleteConfirm,
  showConvertConfirm,
  showUnsavedConfirm,
  canSave,
  onCloseDeleteConfirm,
  onConfirmDelete,
  onCloseConvertConfirm,
  onConfirmConvertToCss,
  onDismissUnsaved,
  onDiscardUnsaved,
  onSaveAndContinueUnsaved,
}: ThemePanelOverlaysProps) {
  return (
    <>
      {showDeleteConfirm && (
        <div className="delete-confirm-overlay">
          <div className="delete-confirm-box">
            <div className="confirm-icon-wrapper">
              <AlertTriangle size={24} color="#ef4444" />
            </div>
            <h4>确认删除</h4>
            <p>确定要删除主题 "{selectedThemeName}" 吗？此操作无法撤销。</p>
            <div className="delete-confirm-actions">
              <button
                type="button"
                className="btn-secondary"
                onClick={onCloseDeleteConfirm}
              >
                取消
              </button>
              <button
                type="button"
                className="btn-primary"
                style={{ background: "#ef4444", boxShadow: "none" }}
                onClick={onConfirmDelete}
              >
                确认删除
              </button>
            </div>
          </div>
        </div>
      )}

      {showConvertConfirm && (
        <div className="delete-confirm-overlay">
          <div className="delete-confirm-box">
            <div className="confirm-icon-wrapper warn">
              <FileCode2 size={24} color="#d97706" />
            </div>
            <h4>转为纯 CSS 主题？</h4>
            <p>
              转换后将解锁完整 CSS
              源码自由编辑，但无法再切回可视化控件模式（若只需局部微调，可使用「CSS」标签页）。
            </p>
            <div className="delete-confirm-actions">
              <button
                type="button"
                className="btn-secondary"
                onClick={onCloseConvertConfirm}
              >
                取消
              </button>
              <button
                type="button"
                className="btn-primary"
                onClick={onConfirmConvertToCss}
              >
                确认转换
              </button>
            </div>
          </div>
        </div>
      )}

      {showUnsavedConfirm && (
        <div className="delete-confirm-overlay">
          <div className="delete-confirm-box">
            <div className="confirm-icon-wrapper warn">
              <AlertTriangle size={24} color="#d97706" />
            </div>
            <h4>有未保存的更改</h4>
            <p>离开当前主题前，是否先保存刚才的修改？</p>
            <div className="delete-confirm-actions">
              <button
                type="button"
                className="btn-secondary"
                onClick={onDismissUnsaved}
              >
                继续编辑
              </button>
              <button
                type="button"
                className="btn-secondary danger-text"
                onClick={onDiscardUnsaved}
              >
                放弃更改
              </button>
              {canSave && (
                <button
                  type="button"
                  className="btn-primary"
                  onClick={onSaveAndContinueUnsaved}
                >
                  保存并继续
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
