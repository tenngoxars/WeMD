import { useRef, useState } from "react";
import { ChevronUp } from "lucide-react";
import { useClickOutside } from "../../../hooks/useClickOutside";

const VARIABLES = [
  {
    label: "文章字数",
    token: "{{wordCount}}",
    desc: "随正文变化实时更新（预览、复制、导出自动计算）",
  },
  {
    label: "预计阅读",
    token: "{{readTime}}",
    desc: "随字数实时估算阅读分钟数（约 400 字/分钟）",
  },
  {
    label: "文章标题",
    token: "{{title}}",
    desc: "插入时替换为当前文章标题（如版权声明）",
  },
  {
    label: "当前日期",
    token: "{{date}}",
    desc: "插入时替换为今天日期（如 2026-12-29）",
  },
  { label: "光标位置", token: "{{cursor}}", desc: "插入后将光标定位到此处" },
] as const;

export function SnippetVarMenu({
  onInsertToken,
}: {
  onInsertToken: (token: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useClickOutside(menuRef, open, () => setOpen(false));

  return (
    <div className="snippet-var-wrap" ref={menuRef}>
      <button
        type="button"
        className={`snippet-micro-btn${open ? " active" : ""}`}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <span>插入动态变量</span>
        <ChevronUp
          size={13}
          className={`snippet-var-chevron${open ? " open" : ""}`}
        />
      </button>

      {open && (
        <div className="snippet-popover snippet-var-popover">
          <div className="snippet-var-popover-head">
            插入时自动替换为对应内容
          </div>
          {VARIABLES.map((v) => (
            <button
              key={v.token}
              type="button"
              className="snippet-var-option"
              onClick={() => {
                onInsertToken(v.token);
                setOpen(false);
              }}
            >
              <span className="snippet-var-option-top">
                <span className="snippet-var-option-label">{v.label}</span>
                <code className="snippet-var-option-code">{v.token}</code>
              </span>
              <span className="snippet-var-option-desc">{v.desc}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
