import { useEffect, useState, type CSSProperties } from "react";
import type {
  DesignerInspectTarget,
  HeadingLevel,
  HeadingStyle,
  SectionProps,
} from "../types";
import { headingSizePresets } from "../../../../config/styleOptions";
import {
  applyQuoteSurface,
  inferQuoteSurface,
  type QuoteSurface,
} from "../themeModel";
import {
  CompactColorInput,
  Disclosure,
  NumberStepper,
  SwitchRow,
} from "../InspectorControls";

interface TypographyQuoteSectionProps extends SectionProps {
  inspectTarget?: DesignerInspectTarget | null;
}

const HEADING_LEVELS: { id: HeadingLevel; label: string }[] = [
  { id: "h1", label: "H1" },
  { id: "h2", label: "H2" },
  { id: "h3", label: "H3" },
  { id: "h4", label: "H4" },
];

// 首屏精选 6 套差异最大、高颜值的微信安全标题样式（3×2 整齐两行）
const CURATED_HEADING_PRESETS = [
  { id: "simple", label: "无装饰" },
  { id: "left-border", label: "左竖线" },
  { id: "underline-accent", label: "底彩线" },
  { id: "double-line", label: "双线" },
  { id: "badge-bar", label: "渐变条" },
  { id: "pill", label: "高亮胶囊" },
];

// 折叠细节中补充的其余 4 套微信安全标题装饰
const EXTRA_HEADING_PRESETS = [
  { id: "bottom-border", label: "通栏底线" },
  { id: "boxed", label: "浅底色块" },
  { id: "bottom-highlight", label: "底部高亮" },
  { id: "bracket", label: "括号装饰" },
];

// 首屏精选 4 套差异最大的微信安全引用样式（2×2 整齐两行）
const CURATED_QUOTE_PRESETS = [
  { id: "left-border", label: "经典竖线" },
  { id: "quotation-marks", label: "大引号" },
  { id: "card-soft", label: "柔和卡片" },
  { id: "corner-frame", label: "直角边框" },
];

// 折叠细节中补充的其余 3 套微信安全引用装饰
const EXTRA_QUOTE_PRESETS = [
  { id: "top-bottom-border", label: "上下双线" },
  { id: "boxed", label: "极简边框" },
  { id: "center-accent", label: "居中强调" },
];

const QUOTE_SURFACES: { id: QuoteSurface; label: string }[] = [
  { id: "none", label: "无底色" },
  { id: "neutral", label: "浅灰" },
  { id: "tinted", label: "主题浅底" },
];

const QUOTE_BORDER_STYLES: {
  id: "solid" | "dashed" | "dotted" | "double";
  label: string;
}[] = [
  { id: "solid", label: "实线" },
  { id: "dashed", label: "虚线" },
  { id: "dotted", label: "点线" },
  { id: "double", label: "双线" },
];

const DEFAULT_HEADING_INK: Record<HeadingLevel, string> = {
  h1: "#111827",
  h2: "#1F2937",
  h3: "#374151",
  h4: "#4B5563",
};

export function TypographyQuoteSection({
  variables,
  updateVariable,
  commitVariables,
  inspectTarget,
}: TypographyQuoteSectionProps) {
  const [activeLevel, setActiveLevel] = useState<HeadingLevel>(
    () => inspectTarget?.headingLevel ?? "h1",
  );

  useEffect(() => {
    if (inspectTarget?.headingLevel) {
      setActiveLevel(inspectTarget.headingLevel);
    }
  }, [inspectTarget]);

  const glyphStyle = {
    "--glyph-color": variables.primaryColor,
  } as CSSProperties;

  const currentHeading = variables[activeLevel];
  const sizeBounds = headingSizePresets[activeLevel];
  const isPillPreset = currentHeading.preset === "pill";
  const isAccentColor =
    currentHeading.color.trim().toLowerCase() ===
    variables.primaryColor.trim().toLowerCase();
  const quoteSurface = inferQuoteSurface(variables);

  const updateHeading = (patch: Partial<HeadingStyle>) => {
    commitVariables((prev) => ({
      ...prev,
      [activeLevel]: { ...prev[activeLevel], ...patch },
    }));
  };

  return (
    <div className="ds-stack" style={glyphStyle}>
      {/* 标题（严格按 H1 → H2 → H3 → H4 顺序） */}
      <div className="ds-group" data-block="heading">
        <div className="ds-section-title">标题</div>

        <div className="ds-segmented" role="tablist" aria-label="标题级别">
          {HEADING_LEVELS.map((level) => (
            <button
              type="button"
              role="tab"
              aria-selected={activeLevel === level.id}
              key={level.id}
              className={`ds-seg-btn ${activeLevel === level.id ? "active" : ""}`}
              onClick={() => setActiveLevel(level.id)}
            >
              {level.label}
            </button>
          ))}
        </div>

        <div className="ds-preset-grid col-3">
          {CURATED_HEADING_PRESETS.map((preset) => {
            const active =
              preset.id === "simple"
                ? !currentHeading.preset || currentHeading.preset === "simple"
                : currentHeading.preset === preset.id;
            return (
              <button
                type="button"
                key={preset.id}
                className={`ds-preset-btn ${active ? "active" : ""}`}
                onClick={() => updateHeading({ preset: preset.id })}
              >
                <span
                  className={`preset-glyph h-${preset.id}`}
                  aria-hidden="true"
                />
                <span>{preset.label}</span>
              </button>
            );
          })}
        </div>

        <div className="ds-switch-grid">
          <SwitchRow
            label="标题居中"
            ariaLabel={`${activeLevel.toUpperCase()} 标题居中`}
            checked={currentHeading.centered ?? false}
            onChange={(val) => updateHeading({ centered: val })}
          />
          <SwitchRow
            label={isPillPreset ? "胶囊反白文字" : "跟随主题色"}
            ariaLabel={`${activeLevel.toUpperCase()} 跟随主题色`}
            title={
              isPillPreset ? "胶囊标题文字固定反白以保证可读性" : undefined
            }
            checked={isPillPreset ? false : isAccentColor}
            disabled={isPillPreset}
            onChange={(val) =>
              updateHeading({
                color: val
                  ? variables.primaryColor
                  : DEFAULT_HEADING_INK[activeLevel],
              })
            }
          />
        </div>

        <Disclosure
          title="标题细节"
          summary={`${currentHeading.fontSize}px · ${currentHeading.fontWeight === "normal" ? "常规" : "粗体"} · 边距 ${currentHeading.marginTop}/${currentHeading.marginBottom}`}
        >
          <div className="ds-sub-stack">
            <div className="ds-field-compact">
              <span className="ds-prop-label">更多装饰样式</span>
              <div className="ds-segmented">
                {EXTRA_HEADING_PRESETS.map((preset) => (
                  <button
                    type="button"
                    key={preset.id}
                    className={`ds-seg-btn ${currentHeading.preset === preset.id ? "active" : ""}`}
                    onClick={() => updateHeading({ preset: preset.id })}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="ds-prop-grid">
              <div className="ds-prop-cell">
                <span className="ds-prop-label">字号</span>
                <NumberStepper
                  label={`${activeLevel.toUpperCase()} 字号`}
                  value={currentHeading.fontSize}
                  min={sizeBounds.min}
                  max={sizeBounds.max}
                  step={1}
                  unit="px"
                  onChange={(val) => updateHeading({ fontSize: val })}
                />
              </div>
              <div className="ds-prop-cell">
                <span className="ds-prop-label">文字颜色</span>
                <CompactColorInput
                  label={`${activeLevel.toUpperCase()} 文字颜色`}
                  value={currentHeading.color}
                  fallbackColor={DEFAULT_HEADING_INK[activeLevel]}
                  disabled={isPillPreset}
                  onChange={(color) => updateHeading({ color })}
                />
              </div>
              <div className="ds-prop-cell">
                <span className="ds-prop-label">字重</span>
                <div className="ds-segmented compact">
                  <button
                    type="button"
                    className={`ds-seg-btn ${(currentHeading.fontWeight || "bold") === "bold" ? "active" : ""}`}
                    onClick={() => updateHeading({ fontWeight: "bold" })}
                  >
                    粗体
                  </button>
                  <button
                    type="button"
                    className={`ds-seg-btn ${currentHeading.fontWeight === "normal" ? "active" : ""}`}
                    onClick={() => updateHeading({ fontWeight: "normal" })}
                  >
                    常规
                  </button>
                </div>
              </div>
              <div className="ds-prop-cell">
                <span className="ds-prop-label">字间距</span>
                <NumberStepper
                  label={`${activeLevel.toUpperCase()} 字间距`}
                  value={currentHeading.letterSpacing || 0}
                  min={0}
                  max={4}
                  step={0.5}
                  unit="px"
                  onChange={(val) => updateHeading({ letterSpacing: val })}
                />
              </div>
              <div className="ds-prop-cell">
                <span className="ds-prop-label">上边距</span>
                <NumberStepper
                  label={`${activeLevel.toUpperCase()} 上边距`}
                  value={currentHeading.marginTop}
                  min={0}
                  max={60}
                  step={2}
                  unit="px"
                  onChange={(val) => updateHeading({ marginTop: val })}
                />
              </div>
              <div className="ds-prop-cell">
                <span className="ds-prop-label">下边距</span>
                <NumberStepper
                  label={`${activeLevel.toUpperCase()} 下边距`}
                  value={currentHeading.marginBottom}
                  min={0}
                  max={60}
                  step={2}
                  unit="px"
                  onChange={(val) => updateHeading({ marginBottom: val })}
                />
              </div>
            </div>
          </div>
        </Disclosure>
      </div>

      {/* 引用块 */}
      <div className="ds-group" data-block="quote">
        <div className="ds-section-title">引用块</div>

        <div className="ds-preset-grid col-2">
          {CURATED_QUOTE_PRESETS.map((opt) => (
            <button
              type="button"
              key={opt.id}
              className={`ds-preset-btn ${variables.quotePreset === opt.id ? "active" : ""}`}
              onClick={() => updateVariable("quotePreset", opt.id)}
            >
              <span className={`preset-glyph q-${opt.id}`} aria-hidden="true" />
              <span>{opt.label}</span>
            </button>
          ))}
        </div>

        <div className="ds-row">
          <span className="ds-label fixed">引用底色</span>
          <div className="ds-segmented">
            {QUOTE_SURFACES.map((opt) => (
              <button
                type="button"
                key={opt.id}
                className={`ds-seg-btn ${quoteSurface === opt.id ? "active" : ""}`}
                onClick={() =>
                  commitVariables((prev) => applyQuoteSurface(prev, opt.id))
                }
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <Disclosure
          title="引用细节"
          summary={`${variables.quoteFontSize}px · 边框 ${variables.quoteBorderWidth}px`}
        >
          <div className="ds-sub-stack">
            <div className="ds-field-compact">
              <span className="ds-prop-label">更多引用样式</span>
              <div className="ds-segmented">
                {EXTRA_QUOTE_PRESETS.map((opt) => (
                  <button
                    type="button"
                    key={opt.id}
                    className={`ds-seg-btn ${variables.quotePreset === opt.id ? "active" : ""}`}
                    onClick={() => updateVariable("quotePreset", opt.id)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="ds-prop-grid">
              <div className="ds-prop-cell">
                <span className="ds-prop-label">文字颜色</span>
                <CompactColorInput
                  label="引用文字颜色"
                  value={variables.quoteTextColor}
                  fallbackColor="#666666"
                  onChange={(color) => updateVariable("quoteTextColor", color)}
                />
              </div>
              <div className="ds-prop-cell">
                <span className="ds-prop-label">边框颜色</span>
                <CompactColorInput
                  label="引用边框颜色"
                  value={variables.quoteBorderColor}
                  fallbackColor={variables.primaryColor}
                  onChange={(color) =>
                    updateVariable("quoteBorderColor", color)
                  }
                />
              </div>
              <div className="ds-prop-cell">
                <span className="ds-prop-label">背景颜色</span>
                <CompactColorInput
                  label="引用背景颜色"
                  value={variables.quoteBackground}
                  fallbackColor="#F6F7F9"
                  allowInherit
                  inheritValue="transparent"
                  inheritLabel="透明"
                  onChange={(color) => updateVariable("quoteBackground", color)}
                />
              </div>
              <div className="ds-prop-cell">
                <span className="ds-prop-label">边框粗细</span>
                <NumberStepper
                  label="引用边框粗细"
                  value={variables.quoteBorderWidth}
                  min={1}
                  max={8}
                  step={1}
                  unit="px"
                  onChange={(val) => updateVariable("quoteBorderWidth", val)}
                />
              </div>
            </div>

            <div className="ds-field-compact">
              <span className="ds-prop-label">边框线型</span>
              <div className="ds-segmented">
                {QUOTE_BORDER_STYLES.map((opt) => (
                  <button
                    type="button"
                    key={opt.id}
                    className={`ds-seg-btn ${variables.quoteBorderStyle === opt.id ? "active" : ""}`}
                    onClick={() => updateVariable("quoteBorderStyle", opt.id)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="ds-prop-grid">
              <div className="ds-prop-cell">
                <span className="ds-prop-label">引文字号</span>
                <NumberStepper
                  label="引用字号"
                  value={variables.quoteFontSize}
                  min={12}
                  max={20}
                  step={1}
                  unit="px"
                  onChange={(val) => updateVariable("quoteFontSize", val)}
                />
              </div>
              <div className="ds-prop-cell">
                <span className="ds-prop-label">引文行高</span>
                <NumberStepper
                  label="引用行高"
                  value={variables.quoteLineHeight}
                  min={1.2}
                  max={2.2}
                  step={0.05}
                  onChange={(val) => updateVariable("quoteLineHeight", val)}
                />
              </div>
              <div className="ds-prop-cell">
                <span className="ds-prop-label">上下内距</span>
                <NumberStepper
                  label="引用上下内距"
                  value={variables.quotePaddingY}
                  min={4}
                  max={32}
                  step={2}
                  unit="px"
                  onChange={(val) => updateVariable("quotePaddingY", val)}
                />
              </div>
              <div className="ds-prop-cell">
                <span className="ds-prop-label">左右内距</span>
                <NumberStepper
                  label="引用左右内距"
                  value={variables.quotePaddingX}
                  min={8}
                  max={36}
                  step={2}
                  unit="px"
                  onChange={(val) => updateVariable("quotePaddingX", val)}
                />
              </div>
            </div>

            <SwitchRow
              label="引用文字居中"
              checked={variables.quoteTextCentered}
              onChange={(val) => updateVariable("quoteTextCentered", val)}
            />
          </div>
        </Disclosure>
      </div>
    </div>
  );
}
