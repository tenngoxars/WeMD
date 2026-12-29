import { memo, useMemo } from "react";
import { ImagePlus, Loader2, Sparkles, Square, Upload, X } from "lucide-react";
import type {
  CoverImagePlacement,
  CoverLocalImage,
} from "../../../services/ai/aiCoverPrompt";
import type { ExportFont } from "../../../services/exportFonts";
import {
  ExportDropdown,
  type ExportDropdownOption,
} from "../../Export/ExportDropdown";
import { Switch } from "../../common";
import { COVER_PRESET_FONTS } from "../../../services/ai/aiCoverPrefs";

interface AiCoverSidebarProps {
  userNote: string;
  onUserNoteChange: (val: string) => void;
  fontId: string;
  onFontIdChange: (val: string) => void;
  catalog: ExportFont[];
  fontLoading: boolean;
  deepThinking: boolean;
  onDeepThinkingChange: (val: boolean) => void;
  logo: CoverLocalImage | null;
  onPickLogoClick: () => void;
  onClearLogo: () => void;
  localImage: CoverLocalImage | null;
  onPickImageClick: () => void;
  onClearImage: () => void;
  imagePlacement: CoverImagePlacement;
  onImagePlacementChange: (val: CoverImagePlacement) => void;
  running: boolean;
  hasGenerated: boolean;
  onGenerate: () => void;
  onCancel: () => void;
}

export const AiCoverSidebar = memo(function AiCoverSidebar({
  userNote,
  onUserNoteChange,
  fontId,
  onFontIdChange,
  catalog,
  fontLoading,
  deepThinking,
  onDeepThinkingChange,
  logo,
  onPickLogoClick,
  onClearLogo,
  localImage,
  onPickImageClick,
  onClearImage,
  imagePlacement,
  onImagePlacementChange,
  running,
  hasGenerated,
  onGenerate,
  onCancel,
}: AiCoverSidebarProps) {
  const fontOptions: ExportDropdownOption[] = useMemo(
    () => [
      ...COVER_PRESET_FONTS.map((f) => ({
        value: f.id,
        label: f.label,
        fontFamily: f.family,
      })),
      ...catalog.map((font) => ({
        value: font.id,
        label: font.label,
        fontFamily: `"${font.family}", sans-serif`,
      })),
    ],
    [catalog],
  );

  return (
    <aside className="cover-sidebar">
      <div className="cover-sidebar-scroll">
        <div className="cover-field">
          <label htmlFor="cover-note" className="cover-label">
            补充要求<span>可选</span>
          </label>
          <textarea
            id="cover-note"
            className="cover-textarea"
            rows={3}
            value={userNote}
            onChange={(e) => onUserNoteChange(e.target.value)}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && !running) {
                e.preventDefault();
                onGenerate();
              }
            }}
            placeholder="可选，如：配色偏好、氛围风格、指定封面标题或小图文案"
          />
        </div>

        <div className="cover-field">
          <label htmlFor="cover-font" className="cover-label">
            字体
            {fontLoading && <Loader2 size={12} className="spinning" />}
          </label>
          <ExportDropdown
            id="cover-font"
            value={fontId}
            options={fontOptions}
            onChange={onFontIdChange}
            ariaLabel="封面字体"
            menuClassName="cover-font-menu"
          />
        </div>

        <div className="cover-field">
          <div className="cover-label">
            品牌 Logo<span>自动记住</span>
          </div>
          {logo ? (
            <div className="cover-asset-chip">
              <img
                src={logo.dataUrl}
                alt="Logo"
                className="cover-asset-thumb is-contain"
              />
              <span className="cover-asset-name">{logo.name}</span>
              <button
                type="button"
                className="cover-asset-clear"
                aria-label="移除 Logo"
                onClick={onClearLogo}
              >
                <X size={13} />
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="cover-upload-btn"
              onClick={onPickLogoClick}
            >
              <Upload size={13} />
              <span>上传透明 PNG Logo</span>
            </button>
          )}
        </div>

        <div className="cover-field">
          <div className="cover-label">
            本地配图<span>可选</span>
          </div>
          {localImage ? (
            <>
              <div className="cover-asset-chip">
                <img
                  src={localImage.dataUrl}
                  alt="本地配图"
                  className="cover-asset-thumb"
                />
                <span className="cover-asset-name">{localImage.name}</span>
                <button
                  type="button"
                  className="cover-asset-clear"
                  aria-label="移除配图"
                  onClick={onClearImage}
                >
                  <X size={13} />
                </button>
              </div>
              <div
                className="cover-seg-group"
                role="radiogroup"
                aria-label="配图排版方式"
              >
                <button
                  type="button"
                  className={`cover-seg-btn${imagePlacement === "side" ? " active" : ""}`}
                  onClick={() => onImagePlacementChange("side")}
                >
                  右侧主视觉
                </button>
                <button
                  type="button"
                  className={`cover-seg-btn${imagePlacement === "backdrop" ? " active" : ""}`}
                  onClick={() => onImagePlacementChange("backdrop")}
                >
                  铺满底图
                </button>
              </div>
            </>
          ) : (
            <button
              type="button"
              className="cover-upload-btn"
              onClick={onPickImageClick}
            >
              <ImagePlus size={13} />
              <span>上传人物 / 截图 / 照片</span>
            </button>
          )}
        </div>

        <div className="cover-toggle-row">
          <div className="cover-toggle-text">
            <span className="cover-toggle-title">深度构思</span>
            <span className="cover-toggle-desc">
              {deepThinking ? "版式更精细，耗时较长" : "关闭思考，极速出图"}
            </span>
          </div>
          <Switch
            label="深度构思"
            checked={deepThinking}
            disabled={running}
            onChange={onDeepThinkingChange}
          />
        </div>
      </div>

      <div className="cover-sidebar-footer">
        {running ? (
          <button type="button" className="cover-stop-btn" onClick={onCancel}>
            <Square size={12} fill="currentColor" />
            <span>停止生成</span>
          </button>
        ) : (
          <button
            type="button"
            className="cover-generate-btn"
            disabled={fontLoading}
            onClick={onGenerate}
          >
            <Sparkles size={14} />
            <span>{hasGenerated ? "重新生成封面" : "AI 生成封面"}</span>
          </button>
        )}
      </div>
    </aside>
  );
});
