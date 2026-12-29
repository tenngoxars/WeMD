// 工作区隐藏 JSON 文件（.wemd/*.json）通用读写后端：桌面桥 + File System Access + 串行写队列
import type { StorageAdapter } from "../storage/StorageAdapter";
import type { DesktopBridge } from "../types/desktop";
import { getDesktop } from "../lib/platformAdapter";

export interface WorkspaceJsonBackend<T> {
  /** 文件不存在返回 null；内容损坏抛错，交由调用方保留内存与镜像 */
  read: () => Promise<T | null>;
  write: (data: T) => Promise<void>;
}

export interface WorkspaceBackendOptions {
  storageType?: string;
  storageReady?: boolean;
  adapter?: StorageAdapter | null;
  workspacePath?: string | null;
}

interface WorkspaceJsonConfig<T> {
  path: string;
  readDesktop: (
    fs: DesktopBridge["fs"],
  ) => Promise<{ success: boolean; content?: string | null; error?: string }>;
  writeDesktop: (
    fs: DesktopBridge["fs"],
    content: string,
  ) => Promise<{ success: boolean; error?: string }>;
  hasDesktopApi: (fs: DesktopBridge["fs"] | undefined) => boolean;
  parse: (raw: string) => T;
  serialize: (data: T) => string;
  label: string;
}

/** 整文件重写无法合并，连续保存必须串行，保证最后一次写入生效 */
const withSerialWrites = <T>(
  backend: WorkspaceJsonBackend<T>,
): WorkspaceJsonBackend<T> => {
  let queue: Promise<unknown> = Promise.resolve();
  return {
    read: () => backend.read(),
    write: (data) => {
      const next = queue.then(
        () => backend.write(data),
        () => backend.write(data),
      );
      queue = next.catch(() => undefined);
      return next;
    },
  };
};

/** 无工作区文件夹能力时返回 null，调用方回落到 localStorage 镜像 */
export const createWorkspaceJsonBackend = <T>(
  options: WorkspaceBackendOptions,
  config: WorkspaceJsonConfig<T>,
): WorkspaceJsonBackend<T> | null => {
  const desktop = getDesktop();
  if (desktop) {
    if (!options.workspacePath || !config.hasDesktopApi(desktop.fs)) {
      return null;
    }
    const { fs } = desktop;
    return withSerialWrites({
      async read() {
        const res = await config.readDesktop(fs);
        if (!res.success)
          throw new Error(res.error || `读取${config.label}失败`);
        return res.content ? config.parse(res.content) : null;
      },
      async write(data) {
        const res = await config.writeDesktop(fs, config.serialize(data));
        if (!res.success)
          throw new Error(res.error || `写入${config.label}失败`);
      },
    });
  }

  if (
    options.storageType === "filesystem" &&
    options.storageReady &&
    options.adapter
  ) {
    const { adapter } = options;
    return withSerialWrites({
      async read() {
        if (!(await adapter.exists(config.path))) return null;
        const raw = await adapter.readFile(config.path);
        return raw.trim() ? config.parse(raw) : null;
      },
      async write(data) {
        await adapter.writeFile(config.path, config.serialize(data));
      },
    });
  }

  return null;
};
