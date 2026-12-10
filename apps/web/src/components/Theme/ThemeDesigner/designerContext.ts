import { createContext } from "react";

/**
 * 在设计器内部共享当前主题色，供紧凑色块快捷面板自动置顶主题色与浅色衍生
 */
export const DesignerPrimaryColorContext = createContext<string>("#07C160");
