import { FileText, Image as ImageIcon } from "lucide-react";
import type {
  Snippet,
  SnippetVisualMeta,
} from "../../../services/snippets/snippetTypes";

interface SnippetRowContentProps {
  snippet: Snippet;
  visual: SnippetVisualMeta;
}

/** 工具栏下拉与行首 / 浮层共享的单行内容（缩略图/图标 + 名称 + 微标 + 短码） */
export function SnippetRowContent({ snippet, visual }: SnippetRowContentProps) {
  return (
    <>
      <span className="snippet-row-leading" aria-hidden="true">
        {visual.thumbnailUrl ? (
          <img src={visual.thumbnailUrl} alt="" className="snippet-row-thumb" />
        ) : visual.kind === "image" ? (
          <ImageIcon size={14} />
        ) : (
          <FileText size={14} />
        )}
      </span>
      <span className="snippet-row-name">{snippet.name}</span>
      {visual.badge && visual.kind !== "image" && (
        <span className="snippet-row-badge">{visual.badge}</span>
      )}
      {snippet.trigger && (
        <span className="snippet-row-trigger">/{snippet.trigger}</span>
      )}
    </>
  );
}
