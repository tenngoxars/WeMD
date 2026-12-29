import type { CoverImagePlacement, CoverLocalImage } from "./aiCoverPrompt";

export interface CoverSessionState {
  lastValid: { largeSvg: string; squareSvg: string } | null;
  userNote: string;
  localImage: CoverLocalImage | null;
  imagePlacement: CoverImagePlacement;
}

const MAX_SESSION_ENTRIES = 8;
const sessionCache = new Map<string, CoverSessionState>();

export const getCoverSession = (articleKey: string): CoverSessionState | null =>
  sessionCache.get(articleKey) ?? null;

export const saveCoverSession = (
  articleKey: string,
  state: CoverSessionState,
): void => {
  sessionCache.delete(articleKey);
  sessionCache.set(articleKey, state);
  if (sessionCache.size > MAX_SESSION_ENTRIES) {
    const oldest = sessionCache.keys().next().value;
    if (oldest !== undefined) sessionCache.delete(oldest);
  }
};

export interface CoverPresetFont {
  id: string;
  label: string;
  family: string;
}

/** 精选常用开源/免费商用字体（本机已装直接生效，未装平滑回退系统字体） */
export const COVER_PRESET_FONTS: readonly CoverPresetFont[] = [
  {
    id: "default",
    label: "系统默认黑体",
    family: '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif',
  },
  {
    id: "smiley-sans",
    label: "得意黑",
    family: '"Smiley Sans", "PingFang SC", sans-serif',
  },
  {
    id: "misans",
    label: "MiSans",
    family: '"MiSans", "PingFang SC", sans-serif',
  },
  {
    id: "glow-sans",
    label: "未来荧黑",
    family: '"Glow Sans SC", "PingFang SC", sans-serif',
  },
  {
    id: "lxgw-marker",
    label: "霞鹜漫黑",
    family: '"LXGW Marker Gothic", "PingFang SC", sans-serif',
  },
  {
    id: "zcool-huangyou",
    label: "站酷庆科黄油体",
    family: '"ZCOOL QingKe HuangYou", "PingFang SC", sans-serif',
  },
  {
    id: "chill-round",
    label: "寒蝉半圆体",
    family: '"ChillRoundM", "PingFang SC", sans-serif',
  },
  {
    id: "noto-sans",
    label: "思源黑体",
    family: '"Noto Sans CJK SC", "Noto Sans SC", "PingFang SC", sans-serif',
  },
  {
    id: "noto-serif",
    label: "思源宋体",
    family: '"Noto Serif CJK SC", "Noto Serif SC", "Songti SC", serif',
  },
];

const COVER_PREFS_KEY = "wemd-cover-studio-prefs";

export interface CoverBrandPrefs {
  fontId: string;
  logo: CoverLocalImage | null;
  deepThinking: boolean;
}

const DEFAULT_PREFS: CoverBrandPrefs = {
  fontId: "default",
  logo: null,
  deepThinking: true,
};

export const loadCoverBrandPrefs = (): CoverBrandPrefs => {
  if (typeof window === "undefined") return DEFAULT_PREFS;
  try {
    const raw = window.localStorage.getItem(COVER_PREFS_KEY);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw) as Partial<CoverBrandPrefs>;
    const logo =
      parsed.logo &&
      typeof parsed.logo.dataUrl === "string" &&
      typeof parsed.logo.width === "number" &&
      typeof parsed.logo.height === "number"
        ? parsed.logo
        : null;
    return {
      fontId: typeof parsed.fontId === "string" ? parsed.fontId : "default",
      logo,
      deepThinking:
        typeof parsed.deepThinking === "boolean" ? parsed.deepThinking : true,
    };
  } catch {
    return DEFAULT_PREFS;
  }
};

export const saveCoverBrandPrefs = (prefs: CoverBrandPrefs): void => {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(COVER_PREFS_KEY, JSON.stringify(prefs));
  } catch (error) {
    console.warn("保存封面品牌偏好失败:", error);
  }
};

/**
 * 读取本地图片并按最大边长等比压缩为 data URL（纯本地处理，绝不上传图床）。
 * Logo 保留透明通道 PNG；大底图在非 PNG 时输出压缩 JPEG 降低内存与 SVG 导出体积。
 */
export const readLocalImageAsset = async (
  file: File,
  maxEdge: number,
  preserveAlpha: boolean,
): Promise<CoverLocalImage> => {
  if (!file.type.startsWith("image/")) {
    throw new Error("请选择图片文件");
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = objectUrl;
    await img.decode();
    const srcW = img.naturalWidth || 1;
    const srcH = img.naturalHeight || 1;
    const scale = Math.min(1, maxEdge / Math.max(srcW, srcH));
    const width = Math.max(1, Math.round(srcW * scale));
    const height = Math.max(1, Math.round(srcH * scale));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("浏览器不支持图片处理");
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, width, height);

    const usePng =
      preserveAlpha || file.type === "image/png" || file.type === "image/webp";
    const dataUrl = usePng
      ? canvas.toDataURL("image/png")
      : canvas.toDataURL("image/jpeg", 0.9);
    canvas.width = 0;
    canvas.height = 0;
    return { dataUrl, width, height, name: file.name };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
};
