import { Trash2 } from "lucide-react";
import type { SectionProps } from "../types";
import { CssCodeEditor } from "../../CssCodeEditor";

export function CustomCssSection({ variables, updateVariable }: SectionProps) {
  const customCss = variables.customCss || "";

  return (
    <div className="ds-stack ds-custom-css">
      <div className="ds-css-head">
        <span className="ds-label">自定义补充 CSS</span>
        {customCss.trim() && (
          <button
            type="button"
            className="ds-inline-danger"
            onClick={() => updateVariable("customCss", "")}
          >
            <Trash2 size={12} />
            <span>清空</span>
          </button>
        )}
      </div>
      <p className="ds-helper">
        追加在当前主题样式之后，实时生效且随主题一并导出。
      </p>
      <CssCodeEditor
        value={customCss}
        onChange={(next) => updateVariable("customCss", next)}
        compact
        minHeight={240}
        placeholder={
          "/* 作用域以 #wemd 开头，如 #wemd h2 .content、#wemd pre.custom */\n/* 主题色变量：var(--wemd-primary-color) */\n#wemd h2 .content {\n  letter-spacing: 0.08em;\n}"
        }
      />
    </div>
  );
}
