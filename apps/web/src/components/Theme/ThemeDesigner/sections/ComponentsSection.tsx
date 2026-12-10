import { useEffect, useState } from "react";
import type { DesignerInspectTarget, SectionProps } from "../types";
import {
  CODE_THEME_BACKGROUNDS,
  applyTableAccented,
  inferTableAccented,
  tintHexOnWhite,
} from "../themeModel";
import {
  CompactColorInput,
  NumberStepper,
  SwitchRow,
} from "../InspectorControls";

type ComponentSubTab = "code" | "image" | "table" | "list" | "hr" | "other";

interface ComponentsSectionProps extends SectionProps {
  inspectTarget?: DesignerInspectTarget | null;
}

const SUB_TABS: { id: ComponentSubTab; label: string }[] = [
  { id: "code", label: "代码" },
  { id: "image", label: "图片" },
  { id: "table", label: "表格" },
  { id: "list", label: "列表" },
  { id: "hr", label: "分割线" },
  { id: "other", label: "其他" },
];

const CODE_THEMES = [
  { id: "github", label: "GitHub 浅" },
  { id: "vscode", label: "Atom 暗" },
  { id: "solarized-light", label: "Solarized 浅" },
  { id: "dracula", label: "Dracula" },
  { id: "monokai", label: "Monokai" },
  { id: "night-owl", label: "Night Owl" },
  { id: "solarized-dark", label: "Solarized 暗" },
  { id: "atom-one-light", label: "One 浅" },
  { id: "xcode", label: "Xcode" },
];

const INLINE_CODE_STYLES = [
  { id: "simple", label: "基础" },
  { id: "rounded", label: "圆角" },
  { id: "github", label: "极简框" },
  { id: "color-text", label: "下划线" },
];

const UL_STYLES = [
  { value: "disc", label: "实心圆" },
  { value: "circle", label: "空心圆" },
  { value: "square", label: "方块" },
  { value: "none", label: "无" },
];

const OL_STYLES = [
  { value: "decimal", label: "数字" },
  { value: "lower-alpha", label: "字母" },
  { value: "lower-roman", label: "罗马" },
  { value: "cjk-ideographic", label: "中文" },
];

const LIST_FONT_SIZES = [
  { value: "inherit", label: "随正文" },
  { value: "14px", label: "14px" },
  { value: "15px", label: "15px" },
  { value: "16px", label: "16px" },
];

const FOOTNOTE_HEADER_STYLES = [
  { id: "simple", label: "简约" },
  { id: "left-border", label: "左竖线" },
  { id: "bottom-border", label: "底横线" },
  { id: "background", label: "浅底" },
  { id: "pill", label: "胶囊" },
];

const MERMAID_THEMES: {
  id: "base" | "default" | "forest" | "dark" | "neutral";
  label: string;
}[] = [
  { id: "base", label: "随主题" },
  { id: "default", label: "默认" },
  { id: "forest", label: "森林" },
  { id: "dark", label: "暗色" },
  { id: "neutral", label: "中性" },
];

function isSubTab(value?: string): value is ComponentSubTab {
  return SUB_TABS.some((tab) => tab.id === value);
}

export function ComponentsSection({
  variables,
  updateVariable,
  patchVariables,
  commitVariables,
  inspectTarget,
}: ComponentsSectionProps) {
  const [subTab, setSubTab] = useState<ComponentSubTab>(() =>
    isSubTab(inspectTarget?.blockId) ? inspectTarget.blockId : "code",
  );

  useEffect(() => {
    if (isSubTab(inspectTarget?.blockId)) {
      setSubTab(inspectTarget.blockId);
    }
  }, [inspectTarget]);

  const tableAccented = inferTableAccented(variables);

  return (
    <div className="ds-stack">
      {/* 6 个组件子分类切换：每页只聚焦 1 类组件，清爽零拥挤 */}
      <div className="ds-subtabs" role="tablist" aria-label="组件分类">
        {SUB_TABS.map((tab) => (
          <button
            type="button"
            role="tab"
            aria-selected={subTab === tab.id}
            key={tab.id}
            className={`ds-subtab ${subTab === tab.id ? "active" : ""}`}
            onClick={() => setSubTab(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* 代码 */}
      {subTab === "code" && (
        <div className="ds-group" data-block="code">
          <div className="ds-section-title">代码高亮主题</div>
          <div className="ds-preset-grid col-3">
            {CODE_THEMES.map((opt) => (
              <button
                type="button"
                key={opt.id}
                className={`ds-preset-btn compact ${variables.codeTheme === opt.id ? "active" : ""}`}
                onClick={() =>
                  patchVariables({
                    codeTheme: opt.id,
                    codeBackground:
                      CODE_THEME_BACKGROUNDS[opt.id] ||
                      variables.codeBackground,
                  })
                }
              >
                <span>{opt.label}</span>
              </button>
            ))}
          </div>

          <div className="ds-prop-grid">
            <div className="ds-prop-cell">
              <span className="ds-prop-label">代码字号</span>
              <NumberStepper
                label="代码块字号"
                value={variables.codeFontSize}
                min={11}
                max={18}
                step={1}
                unit="px"
                onChange={(val) => updateVariable("codeFontSize", val)}
              />
            </div>
            <div className="ds-prop-cell">
              <span className="ds-prop-label">代码块底色</span>
              <CompactColorInput
                label="代码块背景色"
                value={variables.codeBackground}
                fallbackColor="#F8F8F8"
                onChange={(color) => updateVariable("codeBackground", color)}
              />
            </div>
          </div>

          <SwitchRow
            label="Mac 窗口圆点栏"
            checked={variables.showMacBar}
            onChange={(val) => updateVariable("showMacBar", val)}
          />

          <div className="ds-section-title ds-spaced-title">行内代码</div>
          <div className="ds-segmented">
            {INLINE_CODE_STYLES.map((opt) => (
              <button
                type="button"
                key={opt.id}
                className={`ds-seg-btn ${variables.inlineCodeStyle === opt.id ? "active" : ""}`}
                onClick={() => updateVariable("inlineCodeStyle", opt.id)}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="ds-prop-grid">
            <div className="ds-prop-cell">
              <span className="ds-prop-label">文字颜色</span>
              <CompactColorInput
                label="行内代码文字色"
                value={variables.inlineCodeColor}
                fallbackColor="#C7254E"
                onChange={(color) => updateVariable("inlineCodeColor", color)}
              />
            </div>
            <div className="ds-prop-cell">
              <span className="ds-prop-label">背景颜色</span>
              <CompactColorInput
                label="行内代码背景色"
                value={variables.inlineCodeBackground}
                fallbackColor="#F9F2F4"
                onChange={(color) =>
                  updateVariable("inlineCodeBackground", color)
                }
              />
            </div>
          </div>
        </div>
      )}

      {/* 图片 */}
      {subTab === "image" && (
        <div className="ds-group" data-block="image">
          <div className="ds-section-title">图片样式</div>
          <div className="ds-prop-grid">
            <div className="ds-prop-cell">
              <span className="ds-prop-label">圆角大小</span>
              <NumberStepper
                label="图片圆角"
                value={variables.imageBorderRadius}
                min={0}
                max={24}
                step={2}
                unit="px"
                onChange={(val) => updateVariable("imageBorderRadius", val)}
              />
            </div>
            <div className="ds-prop-cell">
              <span className="ds-prop-label">上下边距</span>
              <NumberStepper
                label="图片上下边距"
                value={variables.imageMargin}
                min={4}
                max={40}
                step={2}
                unit="px"
                onChange={(val) => updateVariable("imageMargin", val)}
              />
            </div>
          </div>

          <SwitchRow
            label="图片柔和阴影"
            checked={variables.imageShadow}
            onChange={(val) => updateVariable("imageShadow", val)}
          />

          <div className="ds-section-title ds-spaced-title">
            图片说明（图注）
          </div>
          <div className="ds-row">
            <span className="ds-label fixed">对齐方式</span>
            <div className="ds-segmented">
              {(
                [
                  { id: "left", label: "左对齐" },
                  { id: "center", label: "居中" },
                  { id: "right", label: "右对齐" },
                ] as const
              ).map((opt) => (
                <button
                  type="button"
                  key={opt.id}
                  className={`ds-seg-btn ${variables.imageCaptionTextAlign === opt.id ? "active" : ""}`}
                  onClick={() =>
                    updateVariable("imageCaptionTextAlign", opt.id)
                  }
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="ds-prop-grid">
            <div className="ds-prop-cell">
              <span className="ds-prop-label">图注字号</span>
              <NumberStepper
                label="图注字号"
                value={variables.imageCaptionFontSize}
                min={11}
                max={18}
                step={1}
                unit="px"
                onChange={(val) => updateVariable("imageCaptionFontSize", val)}
              />
            </div>
            <div className="ds-prop-cell">
              <span className="ds-prop-label">图注颜色</span>
              <CompactColorInput
                label="图注颜色"
                value={variables.imageCaptionColor}
                fallbackColor="#999999"
                onChange={(color) => updateVariable("imageCaptionColor", color)}
              />
            </div>
          </div>
        </div>
      )}

      {/* 表格 */}
      {subTab === "table" && (
        <div className="ds-group" data-block="table">
          <div className="ds-section-title">表格样式</div>
          <div className="ds-switch-grid">
            <SwitchRow
              label="表格斑马纹"
              checked={variables.tableZebra}
              onChange={(val) => updateVariable("tableZebra", val)}
            />
            <SwitchRow
              label="表头主题色"
              checked={tableAccented}
              onChange={(val) =>
                commitVariables((prev) => applyTableAccented(prev, val))
              }
            />
          </div>

          <div className="ds-prop-grid">
            <div className="ds-prop-cell">
              <span className="ds-prop-label">表头底色</span>
              <CompactColorInput
                label="表头背景色"
                value={variables.tableHeaderBackground}
                fallbackColor="#F8F8F8"
                onChange={(color) =>
                  updateVariable("tableHeaderBackground", color)
                }
              />
            </div>
            <div className="ds-prop-cell">
              <span className="ds-prop-label">表头文字</span>
              <CompactColorInput
                label="表头文字颜色"
                value={variables.tableHeaderColor}
                fallbackColor={variables.paragraphColor}
                fallbackLabel="随正文"
                allowInherit
                inheritValue="inherit"
                inheritLabel="跟随正文"
                onChange={(color) => updateVariable("tableHeaderColor", color)}
              />
            </div>
            <div className="ds-prop-cell">
              <span className="ds-prop-label">边框颜色</span>
              <CompactColorInput
                label="表格边框颜色"
                value={variables.tableBorderColor}
                fallbackColor="#DFE2E5"
                onChange={(color) => updateVariable("tableBorderColor", color)}
              />
            </div>
          </div>
        </div>
      )}

      {/* 列表 */}
      {subTab === "list" && (
        <div className="ds-group" data-block="list">
          <div className="ds-section-title">无序列表符号</div>
          <div className="ds-row">
            <span className="ds-label fixed">一级列表</span>
            <div className="ds-segmented">
              {UL_STYLES.map((opt) => (
                <button
                  type="button"
                  key={opt.value}
                  className={`ds-seg-btn ${variables.ulStyle === opt.value ? "active" : ""}`}
                  onClick={() => updateVariable("ulStyle", opt.value)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
          <div className="ds-row">
            <span className="ds-label fixed">二级列表</span>
            <div className="ds-segmented">
              {UL_STYLES.map((opt) => (
                <button
                  type="button"
                  key={opt.value}
                  className={`ds-seg-btn ${variables.ulStyleL2 === opt.value ? "active" : ""}`}
                  onClick={() => updateVariable("ulStyleL2", opt.value)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="ds-section-title ds-spaced-title">有序列表编号</div>
          <div className="ds-row">
            <span className="ds-label fixed">一级编号</span>
            <div className="ds-segmented">
              {OL_STYLES.map((opt) => (
                <button
                  type="button"
                  key={opt.value}
                  className={`ds-seg-btn ${variables.olStyle === opt.value ? "active" : ""}`}
                  onClick={() => updateVariable("olStyle", opt.value)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
          <div className="ds-row">
            <span className="ds-label fixed">二级编号</span>
            <div className="ds-segmented">
              {OL_STYLES.map((opt) => (
                <button
                  type="button"
                  key={opt.value}
                  className={`ds-seg-btn ${variables.olStyleL2 === opt.value ? "active" : ""}`}
                  onClick={() => updateVariable("olStyleL2", opt.value)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="ds-section-title ds-spaced-title">间距与字号</div>
          <div className="ds-row">
            <span className="ds-label fixed">列表字号</span>
            <div className="ds-segmented">
              {LIST_FONT_SIZES.map((opt) => (
                <button
                  type="button"
                  key={opt.value}
                  className={`ds-seg-btn ${(variables.ulFontSize || "inherit") === opt.value ? "active" : ""}`}
                  onClick={() =>
                    patchVariables({
                      ulFontSize: opt.value,
                      olFontSize: opt.value,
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
              <span className="ds-prop-label">列表项间距</span>
              <NumberStepper
                label="列表项间距"
                value={variables.listSpacing}
                min={0}
                max={16}
                step={1}
                unit="px"
                onChange={(val) => updateVariable("listSpacing", val)}
              />
            </div>
          </div>
        </div>
      )}

      {/* 分割线 */}
      {subTab === "hr" && (
        <div className="ds-group" data-block="hr">
          <div className="ds-section-title">分割线样式</div>
          <div className="ds-segmented">
            {(
              [
                { id: "solid", label: "细线" },
                { id: "dashed", label: "虚线" },
                { id: "dotted", label: "点线" },
                { id: "pill", label: "短线" },
              ] as const
            ).map((style) => (
              <button
                type="button"
                key={style.id}
                className={`ds-seg-btn ${variables.hrStyle === style.id ? "active" : ""}`}
                onClick={() =>
                  commitVariables((prev) => ({
                    ...prev,
                    hrStyle: style.id,
                    hrHeight: style.id === "pill" ? 3 : prev.hrHeight || 1,
                    hrColor:
                      style.id === "pill"
                        ? tintHexOnWhite(prev.primaryColor, 0.45)
                        : prev.hrColor || "#e5e7eb",
                  }))
                }
              >
                {style.label}
              </button>
            ))}
          </div>

          <div className="ds-prop-grid">
            <div className="ds-prop-cell">
              <span className="ds-prop-label">线条粗细</span>
              <NumberStepper
                label="分割线粗细"
                value={variables.hrHeight}
                min={1}
                max={6}
                step={1}
                unit="px"
                onChange={(val) => updateVariable("hrHeight", val)}
              />
            </div>
            <div className="ds-prop-cell">
              <span className="ds-prop-label">上下边距</span>
              <NumberStepper
                label="分割线上下边距"
                value={variables.hrMargin}
                min={8}
                max={48}
                step={4}
                unit="px"
                onChange={(val) => updateVariable("hrMargin", val)}
              />
            </div>
            <div className="ds-prop-cell">
              <span className="ds-prop-label">线条颜色</span>
              <CompactColorInput
                label="分割线颜色"
                value={variables.hrColor}
                fallbackColor="#E5E7EB"
                onChange={(color) => updateVariable("hrColor", color)}
              />
            </div>
          </div>
        </div>
      )}

      {/* 其他：提示块 / 脚注 / Mermaid */}
      {subTab === "other" && (
        <div className="ds-group" data-block="other">
          <div className="ds-section-title">提示块</div>
          <div className="ds-segmented">
            <button
              type="button"
              className={`ds-seg-btn ${variables.calloutStyle !== "primary" ? "active" : ""}`}
              onClick={() => updateVariable("calloutStyle", "default")}
            >
              默认彩色
            </button>
            <button
              type="button"
              className={`ds-seg-btn ${variables.calloutStyle === "primary" ? "active" : ""}`}
              onClick={() => updateVariable("calloutStyle", "primary")}
            >
              跟随主题色
            </button>
          </div>

          <div className="ds-section-title ds-spaced-title">脚注</div>
          <div className="ds-row">
            <span className="ds-label fixed">脚注标题</span>
            <input
              type="text"
              className="ds-text-input"
              value={variables.footnoteHeader}
              onChange={(e) => updateVariable("footnoteHeader", e.target.value)}
              placeholder="留空则不显示标题…"
            />
          </div>

          <div className="ds-segmented">
            {FOOTNOTE_HEADER_STYLES.map((opt) => (
              <button
                type="button"
                key={opt.id}
                className={`ds-seg-btn ${variables.footnoteHeaderStyle === opt.id ? "active" : ""}`}
                onClick={() => updateVariable("footnoteHeaderStyle", opt.id)}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="ds-prop-grid">
            <div className="ds-prop-cell">
              <span className="ds-prop-label">标题颜色</span>
              <CompactColorInput
                label="脚注标题颜色"
                value={variables.footnoteHeaderColor}
                fallbackColor={variables.primaryColor}
                fallbackLabel="随主题"
                allowInherit
                inheritValue=""
                inheritLabel="跟随主题色"
                onChange={(color) =>
                  updateVariable("footnoteHeaderColor", color)
                }
              />
            </div>
            <div className="ds-prop-cell">
              <span className="ds-prop-label">文字颜色</span>
              <CompactColorInput
                label="脚注文字颜色"
                value={variables.footnoteColor}
                fallbackColor="#666666"
                fallbackLabel="默认灰"
                allowInherit
                inheritValue=""
                inheritLabel="默认灰"
                onChange={(color) => updateVariable("footnoteColor", color)}
              />
            </div>
            <div className="ds-prop-cell">
              <span className="ds-prop-label">脚注字号</span>
              <NumberStepper
                label="脚注字号"
                value={variables.footnoteFontSize}
                min={11}
                max={16}
                step={1}
                unit="px"
                onChange={(val) => updateVariable("footnoteFontSize", val)}
              />
            </div>
          </div>

          <div className="ds-section-title ds-spaced-title">Mermaid 图表</div>
          <div className="ds-segmented">
            {MERMAID_THEMES.map((opt) => (
              <button
                type="button"
                key={opt.id}
                className={`ds-seg-btn ${variables.mermaidTheme === opt.id ? "active" : ""}`}
                onClick={() => updateVariable("mermaidTheme", opt.id)}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
