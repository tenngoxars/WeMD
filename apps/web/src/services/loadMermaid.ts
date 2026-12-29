import type { default as MermaidApi } from "mermaid";

let mermaidPromise: Promise<typeof MermaidApi> | null = null;

/**
 * 按需加载 Mermaid 并在模块级仅初始化一次，避免编辑预览反复重置全局配置
 * （否则会与 wechatMermaidRenderer 导出期间的 htmlLabels: false 冲突）。
 */
export const loadMermaid = (): Promise<typeof MermaidApi> => {
  if (!mermaidPromise) {
    mermaidPromise = import("mermaid")
      .then(({ default: mermaid }) => {
        mermaid.initialize({ startOnLoad: false });
        return mermaid;
      })
      .catch((error) => {
        mermaidPromise = null;
        throw error;
      });
  }
  return mermaidPromise;
};
