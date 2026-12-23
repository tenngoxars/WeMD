import { useState, useEffect, useRef, useCallback } from "react";
import type {
  BodyFontWeight,
  DesignerInspectTarget,
  DesignerSectionId,
  DesignerVariables,
  HeadingStyle,
} from "./types";
import { defaultVariables, normalizeDesignerVariables } from "./defaults";
import { generateCSS } from "./generateCSS";
import {
  AppearanceSection,
  TypographyQuoteSection,
  ComponentsSection,
  CustomCssSection,
} from "./sections";
import { DesignerPrimaryColorContext } from "./designerContext";
import "../ThemeDesigner.css";

export type {
  BodyFontWeight,
  DesignerVariables,
  HeadingStyle,
  DesignerSectionId,
  DesignerInspectTarget,
};
export { defaultVariables, normalizeDesignerVariables };

interface ThemeDesignerProps {
  onCSSChange: (css: string) => void;
  onVariablesChange?: (variables: DesignerVariables) => void;
  initialVariables?: DesignerVariables;
  initialCSS?: string;
  /** 从预览区点击元素触发的定位目标 */
  inspectTarget?: DesignerInspectTarget | null;
}

const sections: { id: DesignerSectionId; label: string }[] = [
  { id: "appearance", label: "外观" },
  { id: "typography", label: "标题引用" },
  { id: "components", label: "组件" },
  { id: "customCss", label: "CSS" },
];

export function ThemeDesigner({
  onCSSChange,
  onVariablesChange,
  initialVariables,
  initialCSS,
  inspectTarget,
}: ThemeDesignerProps) {
  const [variables, setVariables] = useState<DesignerVariables>(() =>
    normalizeDesignerVariables(initialVariables),
  );
  const [activeSection, setActiveSection] =
    useState<DesignerSectionId>("appearance");

  const contentRef = useRef<HTMLDivElement | null>(null);
  const flashTimerRef = useRef<number | null>(null);
  const flashElRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    setVariables(normalizeDesignerVariables(initialVariables));
  }, [initialVariables]);

  // 响应预览区点击定位
  useEffect(() => {
    if (!inspectTarget) return;
    setActiveSection(inspectTarget.section);
    const frame = window.requestAnimationFrame(() => {
      const container = contentRef.current;
      if (!container) return;
      if (inspectTarget.blockId) {
        const block = container.querySelector<HTMLElement>(
          `[data-block="${inspectTarget.blockId}"]`,
        );
        if (block) {
          block.scrollIntoView({ behavior: "smooth", block: "nearest" });
          if (flashTimerRef.current !== null) {
            window.clearTimeout(flashTimerRef.current);
          }
          flashElRef.current?.classList.remove("ds-block-flash");
          block.classList.remove("ds-block-flash");
          void block.offsetWidth;
          block.classList.add("ds-block-flash");
          flashElRef.current = block;
          flashTimerRef.current = window.setTimeout(() => {
            block.classList.remove("ds-block-flash");
            flashTimerRef.current = null;
          }, 700);
          return;
        }
      }
      container.scrollTop = 0;
    });
    return () => {
      window.cancelAnimationFrame(frame);
      if (flashTimerRef.current !== null) {
        window.clearTimeout(flashTimerRef.current);
        flashTimerRef.current = null;
      }
      flashElRef.current?.classList.remove("ds-block-flash");
    };
  }, [inspectTarget]);

  const onCSSChangeRef = useRef(onCSSChange);
  const onVariablesChangeRef = useRef(onVariablesChange);
  useEffect(() => {
    onCSSChangeRef.current = onCSSChange;
    onVariablesChangeRef.current = onVariablesChange;
  });

  useEffect(() => {
    if (!initialVariables && !initialCSS) {
      onCSSChangeRef.current(generateCSS(defaultVariables));
      onVariablesChangeRef.current?.(defaultVariables);
    }
  }, [initialVariables, initialCSS]);

  useEffect(() => {
    onCSSChangeRef.current(generateCSS(variables));
    onVariablesChangeRef.current?.(variables);
  }, [variables]);

  const commitChange = useCallback(
    (updater: (prev: DesignerVariables) => DesignerVariables) => {
      setVariables((prev) => {
        const next = updater(prev);
        return JSON.stringify(prev) === JSON.stringify(next) ? prev : next;
      });
    },
    [],
  );

  const updateVariable = useCallback(
    <K extends keyof DesignerVariables>(
      key: K,
      value: DesignerVariables[K],
    ) => {
      commitChange((prev) => ({ ...prev, [key]: value }));
    },
    [commitChange],
  );

  const patchVariables = useCallback(
    (updates: Partial<DesignerVariables>) => {
      commitChange((prev) => ({ ...prev, ...updates }));
    },
    [commitChange],
  );

  const hasCustomCss = Boolean(variables.customCss?.trim());

  return (
    <DesignerPrimaryColorContext.Provider value={variables.primaryColor}>
      <div className="theme-designer">
        {/* 整行圆角分段导航 */}
        <div className="ds-header">
          <div className="ds-tabs" role="tablist">
            {sections.map((section) => (
              <button
                type="button"
                role="tab"
                aria-selected={activeSection === section.id}
                key={section.id}
                className={`ds-tab ${activeSection === section.id ? "active" : ""}`}
                onClick={() => setActiveSection(section.id)}
              >
                <span>{section.label}</span>
                {section.id === "customCss" && hasCustomCss && (
                  <span className="ds-tab-dot" aria-label="已填写自定义样式" />
                )}
              </button>
            ))}
          </div>
        </div>

        <div className="ds-content" ref={contentRef}>
          {activeSection === "appearance" && (
            <AppearanceSection
              variables={variables}
              updateVariable={updateVariable}
              patchVariables={patchVariables}
              commitVariables={commitChange}
              inspectTarget={inspectTarget}
            />
          )}

          {activeSection === "typography" && (
            <TypographyQuoteSection
              variables={variables}
              updateVariable={updateVariable}
              patchVariables={patchVariables}
              commitVariables={commitChange}
              inspectTarget={inspectTarget}
            />
          )}

          {activeSection === "components" && (
            <ComponentsSection
              variables={variables}
              updateVariable={updateVariable}
              patchVariables={patchVariables}
              commitVariables={commitChange}
              inspectTarget={inspectTarget}
            />
          )}

          {activeSection === "customCss" && (
            <CustomCssSection
              variables={variables}
              updateVariable={updateVariable}
              patchVariables={patchVariables}
              commitVariables={commitChange}
            />
          )}
        </div>
      </div>
    </DesignerPrimaryColorContext.Provider>
  );
}
