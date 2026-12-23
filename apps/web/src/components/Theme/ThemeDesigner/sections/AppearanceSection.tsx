import { useState } from "react";
import type {
  BodyFontWeight,
  DesignerInspectTarget,
  SectionProps,
} from "../types";
import { normalizeBodyFontWeight } from "../defaults";
import { ColorSelector } from "../../ColorSelector";
import { primaryColorOptions } from "../../../../config/styleOptions";
import {
  BASE_DIRECTIONS,
  applyBrandColor,
  applyFontSizeScale,
  applyReadingDensity,
  buildVariablesFromSpec,
  inferReadingDensity,
  type BaseDirectionPreset,
  type ReadingDensity,
} from "../themeModel";
import {
  CompactColorInput,
  Disclosure,
  NumberStepper,
  SwitchRow,
} from "../InspectorControls";

interface AppearanceSectionProps extends SectionProps {
  inspectTarget?: DesignerInspectTarget | null;
}

const FONT_SIZE_SCALES: { value: "15px" | "16px" | "17px"; label: string }[] = [
  { value: "15px", label: "15px" },
  { value: "16px", label: "16px" },
  { value: "17px", label: "17px" },
];

const DENSITY_OPTIONS: { value: ReadingDensity; label: string }[] = [
  { value: "compact", label: "紧凑" },
  { value: "comfortable", label: "适中" },
  { value: "spacious", label: "宽松" },
];

const BODY_FONT_WEIGHTS: {
  value: BodyFontWeight;
  label: string;
  shortLabel: string;
}[] = [
  { value: "300", label: "偏细（300）", shortLabel: "偏细" },
  { value: "400", label: "常规（400）", shortLabel: "常规" },
  { value: "500", label: "偏粗（500）", shortLabel: "偏粗" },
];

const BOLD_STYLES = [
  { id: "none", label: "纯加粗" },
  { id: "color", label: "主题色" },
  { id: "highlighter", label: "荧光底" },
  { id: "highlighter-bottom", label: "荧光笔" },
  { id: "underline", label: "下划线" },
];

const UNDERLINE_STYLES: {
  id: "solid" | "wavy" | "dotted" | "dashed";
  label: string;
}[] = [
  { id: "solid", label: "实线" },
  { id: "wavy", label: "波浪" },
  { id: "dotted", label: "点线" },
  { id: "dashed", label: "虚线" },
];

const TEXT_COLOR_PRESETS = [
  "#111827",
  "#27272A",
  "#333333",
  "#3F3F46",
  "#3D352E",
  "#52525B",
];

const MARK_BG_PRESETS = [
  "#FFF5B1",
  "#FEF08A",
  "#DCFCE7",
  "#DBEAFE",
  "#FCE7F3",
  "#FDE68A",
];

export function AppearanceSection({
  variables,
  updateVariable,
  patchVariables,
  commitVariables,
  inspectTarget,
}: AppearanceSectionProps) {
  const [appliedDirectionId, setAppliedDirectionId] = useState<string | null>(
    null,
  );
  const currentDensity = inferReadingDensity(variables);
  const currentFontWeight = normalizeBodyFontWeight(variables.fontWeight);
  const fontWeightLabel =
    BODY_FONT_WEIGHTS.find((opt) => opt.value === currentFontWeight)
      ?.shortLabel || "常规";
  const parsedFontSize = Number.parseInt(variables.fontSize, 10) || 16;
  const parsedLineHeight = Number.parseFloat(variables.lineHeight) || 1.7;

  const applyDirection = (dir: BaseDirectionPreset) => {
    setAppliedDirectionId(dir.id);
    commitVariables((prev) => ({
      ...buildVariablesFromSpec(dir.spec),
      // 切换预设风格时保留用户手写的补充 CSS
      customCss: prev.customCss || "",
    }));
  };

  const strongLabel =
    BOLD_STYLES.find((b) => b.id === variables.strongStyle)?.label || "主题色";
  const inlineOpenSignal =
    inspectTarget?.blockId === "inline" ? inspectTarget.token : 0;

  return (
    <div className="ds-stack">
      {/* 3 套预设风格 */}
      <div className="ds-group">
        <div className="ds-section-title">预设风格</div>
        <div className="ds-direction-grid">
          {BASE_DIRECTIONS.map((dir) => {
            const isMatched =
              appliedDirectionId === dir.id &&
              variables.primaryColor.toLowerCase() === dir.accent.toLowerCase();
            return (
              <button
                type="button"
                key={dir.id}
                className={`ds-direction-card ${isMatched ? "active" : ""}`}
                onClick={() => applyDirection(dir)}
                title={`套用「${dir.label}」预设样式`}
              >
                <span className="ds-direction-head">
                  <span
                    className="ds-direction-dot"
                    style={{ background: dir.accent }}
                  />
                  <span className="ds-direction-name">{dir.label}</span>
                </span>
                <span className="ds-direction-desc">{dir.desc}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 主题色 */}
      <div className="ds-group">
        <div className="ds-section-title">主题色</div>
        <ColorSelector
          value={variables.primaryColor}
          presets={primaryColorOptions}
          onChange={(color) => {
            setAppliedDirectionId(null);
            commitVariables((prev) => applyBrandColor(prev, color));
          }}
        />
      </div>

      {/* 正文排版 */}
      <div className="ds-group" data-block="paragraph">
        <div className="ds-section-title">正文排版</div>

        <div className="ds-row">
          <span className="ds-label fixed">正文字号</span>
          <div className="ds-segmented">
            {FONT_SIZE_SCALES.map((opt) => (
              <button
                type="button"
                key={opt.value}
                className={`ds-seg-btn ${variables.fontSize === opt.value ? "active" : ""}`}
                onClick={() =>
                  commitVariables((prev) => applyFontSizeScale(prev, opt.value))
                }
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="ds-row">
          <span className="ds-label fixed">行段间距</span>
          <div className="ds-segmented">
            {DENSITY_OPTIONS.map((opt) => (
              <button
                type="button"
                key={opt.value}
                className={`ds-seg-btn ${currentDensity === opt.value ? "active" : ""}`}
                onClick={() =>
                  commitVariables((prev) =>
                    applyReadingDensity(prev, opt.value),
                  )
                }
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="ds-switch-grid">
          <SwitchRow
            label="两端对齐"
            checked={variables.textJustify}
            onChange={(val) => updateVariable("textJustify", val)}
          />
          <SwitchRow
            label="首行缩进"
            checked={variables.textIndent}
            onChange={(val) => updateVariable("textIndent", val)}
          />
        </div>

        <Disclosure
          title="正文细节"
          summary={`字重 ${fontWeightLabel} · 行高 ${parsedLineHeight} · 段距 ${variables.paragraphMargin}px`}
        >
          <div className="ds-sub-stack">
            <div className="ds-field-compact">
              <span className="ds-prop-label">正文字重</span>
              <div className="ds-segmented" role="group" aria-label="正文字重">
                {BODY_FONT_WEIGHTS.map((opt) => (
                  <button
                    type="button"
                    key={opt.value}
                    aria-pressed={currentFontWeight === opt.value}
                    className={`ds-seg-btn ${currentFontWeight === opt.value ? "active" : ""}`}
                    onClick={() => updateVariable("fontWeight", opt.value)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <p className="ds-helper">
                实际粗细依赖读者设备系统字体：iOS 苹方效果明显，部分安卓与
                Windows 设备可能回退为常规字重。
              </p>
            </div>

            <div className="ds-prop-grid">
              <div className="ds-prop-cell">
                <span className="ds-prop-label">正文颜色</span>
                <CompactColorInput
                  label="正文颜色"
                  value={variables.paragraphColor}
                  fallbackColor="#333333"
                  presets={TEXT_COLOR_PRESETS}
                  onChange={(color) => updateVariable("paragraphColor", color)}
                />
              </div>
              <div className="ds-prop-cell">
                <span className="ds-prop-label">精确字号</span>
                <NumberStepper
                  label="正文字号"
                  value={parsedFontSize}
                  min={12}
                  max={20}
                  step={1}
                  unit="px"
                  onChange={(val) => updateVariable("fontSize", `${val}px`)}
                />
              </div>
              <div className="ds-prop-cell">
                <span className="ds-prop-label">行高</span>
                <NumberStepper
                  label="正文行高"
                  value={parsedLineHeight}
                  min={1.3}
                  max={2.4}
                  step={0.05}
                  onChange={(val) => updateVariable("lineHeight", String(val))}
                />
              </div>
              <div className="ds-prop-cell">
                <span className="ds-prop-label">段落间距</span>
                <NumberStepper
                  label="段落间距"
                  value={variables.paragraphMargin}
                  min={6}
                  max={36}
                  step={2}
                  unit="px"
                  onChange={(val) => updateVariable("paragraphMargin", val)}
                />
              </div>
              <div className="ds-prop-cell">
                <span className="ds-prop-label">字间距</span>
                <NumberStepper
                  label="正文字间距"
                  value={variables.baseLetterSpacing || 0}
                  min={0}
                  max={4}
                  step={0.5}
                  unit="px"
                  onChange={(val) => updateVariable("baseLetterSpacing", val)}
                />
              </div>
              <div className="ds-prop-cell">
                <span className="ds-prop-label">页面边距</span>
                <NumberStepper
                  label="页面左右边距"
                  value={variables.pagePadding ?? 8}
                  min={0}
                  max={24}
                  step={2}
                  unit="px"
                  onChange={(val) => updateVariable("pagePadding", val)}
                />
              </div>
            </div>
          </div>
        </Disclosure>

        <div data-block="inline">
          <Disclosure
            title="链接与行内文字"
            summary={`加粗：${strongLabel}${variables.linkUnderline ? " · 链接下划线" : ""}`}
            openSignal={inlineOpenSignal}
          >
            <div className="ds-sub-stack">
              <div className="ds-field-compact">
                <span className="ds-prop-label">加粗样式</span>
                <div className="ds-segmented">
                  {BOLD_STYLES.map((opt) => (
                    <button
                      type="button"
                      key={opt.id}
                      className={`ds-seg-btn ${variables.strongStyle === opt.id ? "active" : ""}`}
                      onClick={() =>
                        patchVariables({
                          strongStyle: opt.id,
                          strongColor: "inherit",
                        })
                      }
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="ds-prop-grid">
                <div className="ds-prop-cell">
                  <span className="ds-prop-label">加粗颜色</span>
                  <CompactColorInput
                    label="加粗颜色"
                    value={variables.strongColor}
                    fallbackColor={
                      variables.strongStyle === "none"
                        ? variables.paragraphColor
                        : variables.primaryColor
                    }
                    fallbackLabel="随样式"
                    allowInherit
                    inheritValue="inherit"
                    inheritLabel="跟随样式"
                    onChange={(color) => updateVariable("strongColor", color)}
                  />
                </div>
                <div className="ds-prop-cell">
                  <span className="ds-prop-label">链接颜色</span>
                  <CompactColorInput
                    label="链接颜色"
                    value={variables.linkColor}
                    fallbackColor={variables.primaryColor}
                    fallbackLabel="随主题"
                    allowInherit
                    inheritValue=""
                    inheritLabel="跟随主题色"
                    onChange={(color) => updateVariable("linkColor", color)}
                  />
                </div>
              </div>

              <SwitchRow
                label="链接显示下划线"
                checked={variables.linkUnderline}
                onChange={(val) => updateVariable("linkUnderline", val)}
              />

              <div className="ds-prop-grid">
                <div className="ds-prop-cell">
                  <span className="ds-prop-label">斜体颜色</span>
                  <CompactColorInput
                    label="斜体颜色"
                    value={variables.italicColor}
                    fallbackColor={variables.paragraphColor}
                    fallbackLabel="随正文"
                    allowInherit
                    inheritValue="inherit"
                    inheritLabel="跟随正文"
                    onChange={(color) => updateVariable("italicColor", color)}
                  />
                </div>
                <div className="ds-prop-cell">
                  <span className="ds-prop-label">删除线颜色</span>
                  <CompactColorInput
                    label="删除线颜色"
                    value={variables.delColor}
                    fallbackColor="#999999"
                    onChange={(color) => updateVariable("delColor", color)}
                  />
                </div>
                <div className="ds-prop-cell">
                  <span className="ds-prop-label">高亮底色</span>
                  <CompactColorInput
                    label="高亮底色"
                    value={variables.markBackground}
                    fallbackColor="#FFF5B1"
                    presets={MARK_BG_PRESETS}
                    onChange={(color) =>
                      updateVariable("markBackground", color)
                    }
                  />
                </div>
                <div className="ds-prop-cell">
                  <span className="ds-prop-label">高亮文字</span>
                  <CompactColorInput
                    label="高亮文字颜色"
                    value={variables.markColor}
                    fallbackColor={variables.paragraphColor}
                    fallbackLabel="随正文"
                    allowInherit
                    inheritValue="inherit"
                    inheritLabel="跟随正文"
                    onChange={(color) => updateVariable("markColor", color)}
                  />
                </div>
              </div>

              <div className="ds-field-compact">
                <span className="ds-prop-label">下划线样式</span>
                <div className="ds-segmented">
                  {UNDERLINE_STYLES.map((opt) => (
                    <button
                      type="button"
                      key={opt.id}
                      className={`ds-seg-btn ${variables.underlineStyle === opt.id ? "active" : ""}`}
                      onClick={() => updateVariable("underlineStyle", opt.id)}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="ds-prop-grid">
                <div className="ds-prop-cell">
                  <span className="ds-prop-label">下划线颜色</span>
                  <CompactColorInput
                    label="下划线颜色"
                    value={variables.underlineColor}
                    fallbackColor={variables.paragraphColor}
                    fallbackLabel="随正文"
                    allowInherit
                    inheritValue="currentColor"
                    inheritLabel="跟随正文"
                    onChange={(color) =>
                      updateVariable("underlineColor", color)
                    }
                  />
                </div>
              </div>
            </div>
          </Disclosure>
        </div>
      </div>
    </div>
  );
}
