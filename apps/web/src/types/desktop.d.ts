export interface DesktopUpdateEventData {
  latestVersion: string;
  currentVersion: string;
  releaseNotes?: string;
  force?: boolean;
}

export interface DesktopBridge {
  platform: string;
  fs: {
    selectWorkspace: () => Promise<{
      success: boolean;
      path?: string;
      canceled?: boolean;
    }>;
    setWorkspace: (
      dir: string,
    ) => Promise<{ success: boolean; path?: string; error?: string }>;
    listFiles: (
      dir?: string,
    ) => Promise<{ success: boolean; files?: unknown[]; error?: string }>;
    readFile: (
      filePath: string,
    ) => Promise<{ success: boolean; content?: string; error?: string }>;
    readImage: (filePath: string) => Promise<{
      success: boolean;
      data?: string;
      mime?: string;
      error?: string;
    }>;
    resolveImageUrl?: (filePath: string) => string;
    createFile: (payload: { filename?: string; content?: string }) => Promise<{
      success: boolean;
      filePath?: string;
      filename?: string;
      error?: string;
    }>;
    saveFile: (payload: {
      filePath: string;
      content: string;
    }) => Promise<{ success: boolean; error?: string }>;
    renameFile: (payload: {
      oldPath: string;
      newName: string;
    }) => Promise<{ success: boolean; filePath?: string; error?: string }>;
    deleteFile: (
      filePath: string,
    ) => Promise<{ success: boolean; error?: string }>;
    revealInFinder: (filePath: string) => Promise<void>;
    createFolder: (folderName: string) => Promise<{
      success: boolean;
      path?: string;
      name?: string;
      error?: string;
    }>;
    moveFile: (payload: {
      filePath: string;
      targetFolder: string;
    }) => Promise<{ success: boolean; newPath?: string; error?: string }>;
    inspectFolder: (
      folderPath: string,
    ) => Promise<{ success: boolean; entries?: string[]; error?: string }>;
    deleteFolder: (
      payload: string | { folderPath: string; recursive?: boolean },
    ) => Promise<{ success: boolean; error?: string }>;
    renameFolder: (payload: {
      folderPath: string;
      newName: string;
    }) => Promise<{ success: boolean; newPath?: string; error?: string }>;
    moveFolder: (payload: {
      folderPath: string;
      targetFolder: string;
    }) => Promise<{ success: boolean; newPath?: string; error?: string }>;
    readThemes: () => Promise<{
      success: boolean;
      content?: string | null;
      error?: string;
    }>;
    writeThemes: (
      content: string,
    ) => Promise<{ success: boolean; error?: string }>;
    readSnippets: () => Promise<{
      success: boolean;
      content?: string | null;
      error?: string;
    }>;
    writeSnippets: (
      content: string,
    ) => Promise<{ success: boolean; error?: string }>;
    onRefresh: (callback: () => void) => unknown;
    removeRefreshListener: (handler: unknown) => void;
    onMenuNewFile: (callback: () => void) => unknown;
    onMenuSave: (callback: () => void) => unknown;
    onMenuSwitchWorkspace: (callback: () => void) => unknown;
    removeAllListeners: () => void;
  };
  window?: {
    minimize: () => Promise<void>;
    maximize: () => Promise<void>;
    close: () => Promise<void>;
    isMaximized: () => Promise<boolean>;
  };
  update?: {
    onUpdateAvailable?: (
      callback: (data: DesktopUpdateEventData) => void,
    ) => () => void;
    onUpToDate?: (
      callback: (data: { currentVersion: string }) => void,
    ) => () => void;
    onUpdateError?: (callback: () => void) => () => void;
    removeUpdateListener?: (handler: (() => void) | undefined) => void;
    openReleases?: () => void;
    /** 手动检查（强制），结果经上面三个回调返回；Promise 在检查结束时完成 */
    check?: () => Promise<void>;
    /** 当前安装方式能否应用内更新（仅 Tauri） */
    canInstall?: () => Promise<boolean>;
    /** 下载并安装更新后重启；无可用更新包时抛错（仅 Tauri） */
    install?: (
      onProgress?: (downloaded: number, total?: number) => void,
    ) => Promise<void>;
  };
  shell?: {
    openExternal: (url: string) => Promise<void>;
  };
  clipboard?: {
    writeHTML: (payload: {
      html: string;
      text: string;
    }) => Promise<{ success: boolean; error?: string }>;
    writeText: (text: string) => Promise<{ success: boolean; error?: string }>;
  };
  /** 桌面端由原生层发出的请求，不受浏览器跨域限制（Tauri 版提供） */
  net?: {
    fetch: typeof fetch;
  };
  /** 桌面端受控 AI HTTP 代理（仅放行 http/https，支持流式 SSE 与取消） */
  ai?: {
    fetch: typeof fetch;
  };
  /** 跳过 v1.6.1 直接升级时要不要提示迁移方法；只会返回一次 true（仅 Tauri） */
  migration?: {
    takeHint: () => Promise<boolean>;
  };
}

declare global {
  interface Window {
    wemdDesktop?: DesktopBridge;
  }
}

export {};
