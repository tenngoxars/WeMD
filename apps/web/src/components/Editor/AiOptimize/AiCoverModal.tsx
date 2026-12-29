import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CornerDownLeft, Download, Loader2 } from "lucide-react";
import toast from "react-hot-toast";
import { Modal } from "../../common/Modal";
import { useEditorStore } from "../../../store/editorStore";
import { extractArticleTitle } from "../../../services/snippets/snippetExpand";
import {
  AI_SETTINGS_OPEN_EVENT,
  getAiConfig,
} from "../../../services/ai/aiConfig";
import {
  buildCoverGenerateMessages,
  buildCoverRefineMessages,
  parseCoverSvgOutput,
  type CoverImagePlacement,
  type CoverLocalImage,
  type ParsedCoverOutput,
} from "../../../services/ai/aiCoverPrompt";
import {
  COVER_LARGE_SIZE,
  COVER_SQUARE_SIZE,
  renderCombinedCoverPng,
  renderCoverSvgToPng,
  sanitizeAndHydrateCoverSvg,
} from "../../../services/ai/aiCoverSvg";
import {
  COVER_PRESET_FONTS,
  getCoverSession,
  loadCoverBrandPrefs,
  readLocalImageAsset,
  saveCoverBrandPrefs,
  saveCoverSession,
} from "../../../services/ai/aiCoverPrefs";
import {
  getExportFontEmbedCss,
  loadExportFont,
  loadExportFontCatalog,
  type ExportFont,
} from "../../../services/exportFonts";
import { downloadBlob } from "../../../services/longImageCanvas";
import { useOptimizeRun } from "./useOptimizeRun";
import {
  AiCoverPreviewStage,
  ElapsedTimer,
  type CoverViewMode,
} from "./AiCoverPreviewStage";
import { AiCoverSidebar } from "./AiCoverSidebar";
import "./AiCoverModal.css";

interface AiCoverModalProps {
  articleKey: string;
  fallbackTitle?: string;
  open: boolean;
  onClose: () => void;
}

const DEFAULT_FONT_FAMILY =
  '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';

const EMPTY_PARSED: ParsedCoverOutput = {
  largeSvg: null,
  squareSvg: null,
  hasLargeStart: false,
  hasSquareStart: false,
};

const parseCoverStream = (raw: string): ParsedCoverOutput =>
  raw ? parseCoverSvgOutput(raw) : EMPTY_PARSED;

const safeFilePrefix = (title: string): string => {
  const cleaned = title
    .replace(/[\\/:*?"<>|]/g, "_")
    .trim()
    .slice(0, 32);
  return cleaned || "wemd-cover";
};

/** 将清洗后的 SVG 转为 Blob URL，避免每次渲染对数 MB 内嵌字体执行 encodeURIComponent */
function useSvgBlobUrl(svg: string | null): string | null {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!svg) {
      setUrl(null);
      return;
    }
    const blobUrl = URL.createObjectURL(
      new Blob([svg], { type: "image/svg+xml;charset=utf-8" }),
    );
    setUrl(blobUrl);
    return () => URL.revokeObjectURL(blobUrl);
  }, [svg]);

  return url;
}

export function AiCoverModal({
  articleKey,
  fallbackTitle,
  open,
  onClose,
}: AiCoverModalProps) {
  // 弹窗常驻挂载期间不订阅 editorStore.markdown，避免编辑器每次击键触发整窗重渲染
  const articleTitle = useMemo(() => {
    void open;
    const markdown = useEditorStore.getState().markdown;
    return extractArticleTitle(markdown, fallbackTitle);
  }, [open, fallbackTitle]);

  const [initialPrefs] = useState(loadCoverBrandPrefs);
  const [initialSession] = useState(() => getCoverSession(articleKey));
  const [fontId, setFontId] = useState(initialPrefs.fontId);
  const [logo, setLogo] = useState<CoverLocalImage | null>(initialPrefs.logo);
  const [deepThinking, setDeepThinking] = useState(initialPrefs.deepThinking);
  const [localImage, setLocalImage] = useState<CoverLocalImage | null>(
    initialSession?.localImage ?? null,
  );
  const [imagePlacement, setImagePlacement] = useState<CoverImagePlacement>(
    initialSession?.imagePlacement ?? "side",
  );
  const [userNote, setUserNote] = useState(initialSession?.userNote ?? "");
  const [refineInput, setRefineInput] = useState("");
  const [viewMode, setViewMode] = useState<CoverViewMode>("canvas");
  const [catalog, setCatalog] = useState<ExportFont[]>([]);
  const [fontLoading, setFontLoading] = useState(false);
  const [fontReadySeq, setFontReadySeq] = useState(0);
  const [exporting, setExporting] = useState<
    "large" | "square" | "combined" | null
  >(null);
  // 保留最近一次成功生成的原始 SVG（含占位符），避免微调中断或报错时丢图
  const [lastValid, setLastValid] = useState<{
    largeSvg: string;
    squareSvg: string;
  } | null>(initialSession?.lastValid ?? null);
  const [runStartedAt, setRunStartedAt] = useState<number | null>(null);

  const logoInputRef = useRef<HTMLInputElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const didMountPrefsRef = useRef(false);
  const didMountSessionRef = useRef(false);

  const {
    state: runState,
    reasoning,
    thinkingMs,
    start: startRun,
    cancel: cancelRun,
  } = useOptimizeRun<ParsedCoverOutput>(parseCoverStream, {
    isolated: true,
  });

  // 加载 WeMD 托管字体目录
  useEffect(() => {
    if (!open || catalog.length > 0) return;
    let alive = true;
    loadExportFontCatalog()
      .then((fonts) => {
        if (alive) setCatalog(fonts);
      })
      .catch(() => {
        /* 离线时回退系统默认字体，不阻塞使用 */
      });
    return () => {
      alive = false;
    };
  }, [open, catalog.length]);

  const selectedPresetFont = useMemo(
    () => COVER_PRESET_FONTS.find((f) => f.id === fontId) ?? null,
    [fontId],
  );
  const selectedHostedFont = useMemo(
    () => catalog.find((f) => f.id === fontId) ?? null,
    [catalog, fontId],
  );

  // 选中 WeMD 托管字体时按需下载注册，完成后刷新 SVG 字体内嵌
  useEffect(() => {
    if (!open || !selectedHostedFont) {
      setFontLoading(false);
      return;
    }
    let alive = true;
    setFontLoading(true);
    loadExportFont(selectedHostedFont)
      .then(() => {
        if (alive) setFontReadySeq((n) => n + 1);
      })
      .catch((error) => {
        if (alive) {
          toast.error(error instanceof Error ? error.message : "字体加载失败");
          setFontId("default");
        }
      })
      .finally(() => {
        if (alive) setFontLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [open, selectedHostedFont]);

  // 持久化品牌偏好（跳过首次挂载时的无变更同步写盘）
  useEffect(() => {
    if (!didMountPrefsRef.current) {
      didMountPrefsRef.current = true;
      return;
    }
    saveCoverBrandPrefs({ fontId, logo, deepThinking });
  }, [fontId, logo, deepThinking]);

  // 按当前文章缓存封面状态，关闭重开或切文再切回都不丢失
  useEffect(() => {
    if (!didMountSessionRef.current) {
      didMountSessionRef.current = true;
      return;
    }
    saveCoverSession(articleKey, {
      lastValid,
      userNote,
      localImage,
      imagePlacement,
    });
  }, [articleKey, lastValid, userNote, localImage, imagePlacement]);

  // 解析到完整双图时锁存为最新有效版本
  useEffect(() => {
    if (runState.name !== "done" && runState.name !== "running") return;
    const { largeSvg, squareSvg } = runState.parsed;
    if (largeSvg && squareSvg) {
      setLastValid((prev) =>
        prev && prev.largeSvg === largeSvg && prev.squareSvg === squareSvg
          ? prev
          : { largeSvg, squareSvg },
      );
    }
  }, [runState]);

  const activeFontFamily = selectedPresetFont
    ? selectedPresetFont.family
    : selectedHostedFont
      ? `"${selectedHostedFont.family}", ${DEFAULT_FONT_FAMILY}`
      : DEFAULT_FONT_FAMILY;

  const activeFontLabel =
    selectedPresetFont?.label ?? selectedHostedFont?.label ?? "系统默认黑体";

  const fontEmbedCss = useMemo(() => {
    void fontReadySeq;
    return selectedHostedFont
      ? getExportFontEmbedCss(selectedHostedFont.family)
      : null;
  }, [selectedHostedFont, fontReadySeq]);

  const running = runState.name === "running";

  useEffect(() => {
    setRunStartedAt(running ? Date.now() : null);
  }, [running]);

  const hasRawOutput =
    (runState.name === "running" || runState.name === "done") &&
    runState.raw.length > 0;

  const parsedNow =
    runState.name === "running" || runState.name === "done"
      ? runState.parsed
      : EMPTY_PARSED;

  const rawLargeSvg = parsedNow.largeSvg ?? lastValid?.largeSvg ?? null;
  const rawSquareSvg = parsedNow.squareSvg ?? lastValid?.squareSvg ?? null;

  // 大图与小图独立清洗缓存，小图到达时不重复序列化大图
  const { svg: hydratedLargeSvg, error: largeError } = useMemo(() => {
    if (!rawLargeSvg)
      return { svg: null as string | null, error: null as string | null };
    try {
      return {
        svg: sanitizeAndHydrateCoverSvg(rawLargeSvg, {
          ...COVER_LARGE_SIZE,
          logo,
          image: localImage,
          fontEmbedCss,
        }),
        error: null as string | null,
      };
    } catch (error) {
      return {
        svg: null as string | null,
        error: error instanceof Error ? error.message : "大图 SVG 渲染失败",
      };
    }
  }, [rawLargeSvg, logo, localImage, fontEmbedCss]);

  const { svg: hydratedSquareSvg, error: squareError } = useMemo(() => {
    if (!rawSquareSvg)
      return { svg: null as string | null, error: null as string | null };
    try {
      return {
        svg: sanitizeAndHydrateCoverSvg(rawSquareSvg, {
          ...COVER_SQUARE_SIZE,
          logo,
          image: localImage,
          fontEmbedCss,
        }),
        error: null as string | null,
      };
    } catch (error) {
      return {
        svg: null as string | null,
        error: error instanceof Error ? error.message : "小图 SVG 渲染失败",
      };
    }
  }, [rawSquareSvg, logo, localImage, fontEmbedCss]);

  const sanitizeError = largeError ?? squareError;
  const largePreviewUrl = useSvgBlobUrl(hydratedLargeSvg);
  const squarePreviewUrl = useSvgBlobUrl(hydratedSquareSvg);

  const handleGenerate = useCallback(() => {
    const config = getAiConfig();
    const markdown = useEditorStore.getState().markdown;
    const messages = buildCoverGenerateMessages({
      markdown,
      articleTitle,
      userNote,
      regenerate: Boolean(lastValid),
      fontFamily: activeFontFamily,
      fontLabel: activeFontLabel,
      logo,
      image: localImage,
      imagePlacement,
      preference: config.preference,
    });
    void startRun(messages, {
      allowThinking: deepThinking,
      temperature: 0.75,
    });
  }, [
    articleTitle,
    userNote,
    lastValid,
    activeFontFamily,
    activeFontLabel,
    logo,
    localImage,
    imagePlacement,
    deepThinking,
    startRun,
  ]);

  const handlePickLogoClick = useCallback(
    () => logoInputRef.current?.click(),
    [],
  );
  const handleClearLogo = useCallback(() => setLogo(null), []);
  const handlePickImageClick = useCallback(
    () => imageInputRef.current?.click(),
    [],
  );
  const handleClearImage = useCallback(() => setLocalImage(null), []);
  const handleOpenAiSettings = useCallback(() => {
    onClose();
    window.dispatchEvent(new Event(AI_SETTINGS_OPEN_EVENT));
  }, [onClose]);

  const handleRefine = () => {
    const instruction = refineInput.trim();
    if (!instruction || !rawLargeSvg || !rawSquareSvg || running) return;
    setRefineInput("");
    const messages = buildCoverRefineMessages({
      currentLargeSvg: rawLargeSvg,
      currentSquareSvg: rawSquareSvg,
      instruction,
      fontFamily: activeFontFamily,
      logo,
      image: localImage,
      imagePlacement,
    });
    void startRun(messages, { allowThinking: deepThinking });
  };

  const handlePickLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      setLogo(await readLocalImageAsset(file, 400, true));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Logo 读取失败");
    }
  };

  const handlePickImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      setLocalImage(await readLocalImageAsset(file, 1200, false));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "图片读取失败");
    }
  };

  const handleExport = async (kind: "large" | "square" | "combined") => {
    if (exporting) return;
    if (kind === "large" && !hydratedLargeSvg) return;
    if (kind === "square" && !hydratedSquareSvg) return;
    if (kind === "combined" && (!hydratedLargeSvg || !hydratedSquareSvg))
      return;

    setExporting(kind);
    const prefix = safeFilePrefix(articleTitle);
    try {
      if (kind === "large") {
        const blob = await renderCoverSvgToPng(
          hydratedLargeSvg!,
          COVER_LARGE_SIZE.width,
          COVER_LARGE_SIZE.height,
        );
        downloadBlob(blob, `${prefix}-封面大图-2.35x1.png`);
      } else if (kind === "square") {
        const blob = await renderCoverSvgToPng(
          hydratedSquareSvg!,
          COVER_SQUARE_SIZE.width,
          COVER_SQUARE_SIZE.height,
        );
        downloadBlob(blob, `${prefix}-分享小图-1x1.png`);
      } else {
        const blob = await renderCombinedCoverPng(
          hydratedLargeSvg!,
          hydratedSquareSvg!,
        );
        downloadBlob(blob, `${prefix}-封面拼合图-3.35x1.png`);
      }
      toast.success("已保存到本地");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "导出图片失败");
    } finally {
      setExporting(null);
    }
  };

  const errorMessage =
    runState.name === "error"
      ? runState.message
      : runState.name === "done" && !hydratedLargeSvg
        ? sanitizeError || "模型未返回有效封面 SVG，请换一个模型或重试"
        : runState.name === "done" && !hydratedSquareSvg
          ? sanitizeError || "模型未返回完整的 1:1 分享小图，请重试或换一个模型"
          : sanitizeError;

  const showSettingsLink =
    runState.name === "error" ? runState.showSettingsLink : false;

  const canExportLarge = Boolean(hydratedLargeSvg && !running && !exporting);
  const canExportSquare = Boolean(hydratedSquareSvg && !running && !exporting);
  const canExportCombined = Boolean(
    hydratedLargeSvg && hydratedSquareSvg && !running && !exporting,
  );

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="做封面"
      description="AI 绘制 SVG 矢量排版封面（非文生图）· 2.35:1 + 1:1"
      className="cover-modal"
      bodyClassName="cover-modal-body"
    >
      <div className="cover-shell">
        <AiCoverSidebar
          userNote={userNote}
          onUserNoteChange={setUserNote}
          fontId={fontId}
          onFontIdChange={setFontId}
          catalog={catalog}
          fontLoading={fontLoading}
          deepThinking={deepThinking}
          onDeepThinkingChange={setDeepThinking}
          logo={logo}
          onPickLogoClick={handlePickLogoClick}
          onClearLogo={handleClearLogo}
          localImage={localImage}
          onPickImageClick={handlePickImageClick}
          onClearImage={handleClearImage}
          imagePlacement={imagePlacement}
          onImagePlacementChange={setImagePlacement}
          running={running}
          hasGenerated={Boolean(lastValid)}
          onGenerate={handleGenerate}
          onCancel={cancelRun}
        />

        <div className="cover-main">
          <div className="cover-main-header">
            <div
              className="cover-view-tabs"
              role="tablist"
              aria-label="预览模式"
            >
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === "canvas"}
                className={`cover-view-tab${viewMode === "canvas" ? " active" : ""}`}
                onClick={() => setViewMode("canvas")}
              >
                画布视图
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === "feed"}
                className={`cover-view-tab${viewMode === "feed" ? " active" : ""}`}
                onClick={() => setViewMode("feed")}
              >
                手机信息流预览
              </button>
            </div>

            {running && (
              <ElapsedTimer
                startedAt={runStartedAt}
                className="cover-status-pill"
              />
            )}
          </div>

          <div className="cover-stage-scroll">
            <AiCoverPreviewStage
              viewMode={viewMode}
              articleTitle={articleTitle}
              largePreviewUrl={largePreviewUrl}
              squarePreviewUrl={squarePreviewUrl}
              running={running}
              runStartedAt={runStartedAt}
              hasRawOutput={hasRawOutput}
              hasLargeStart={parsedNow.hasLargeStart}
              hasLargeDone={Boolean(parsedNow.largeSvg)}
              hasSquareStart={parsedNow.hasSquareStart}
              hasSquareDone={Boolean(parsedNow.squareSvg)}
              thinking={runState.name === "running" && runState.thinking}
              reasoning={reasoning}
              thinkingMs={thinkingMs}
              errorMessage={errorMessage}
              showSettingsLink={showSettingsLink}
              onOpenAiSettings={handleOpenAiSettings}
            />
          </div>

          {rawLargeSvg && rawSquareSvg && (
            <div className="cover-refine-bar">
              <input
                type="text"
                className="cover-refine-input"
                value={refineInput}
                disabled={running}
                onChange={(e) => setRefineInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    handleRefine();
                  }
                }}
                placeholder="不满意？说一句让 AI 接着改（如：换浅色底、字再大一点、小图改「效率翻倍」）…"
              />
              <button
                type="button"
                className="cover-refine-btn"
                disabled={running || !refineInput.trim()}
                onClick={handleRefine}
              >
                <span>调整</span>
                <CornerDownLeft size={12} />
              </button>
            </div>
          )}

          <div className="cover-main-footer">
            <span className="cover-local-hint">仅本地导出 PNG，不上传图床</span>
            <div className="cover-export-actions">
              <button
                type="button"
                className="cover-btn-secondary"
                disabled={!canExportLarge}
                onClick={() => void handleExport("large")}
              >
                {exporting === "large" ? (
                  <Loader2 size={13} className="spinning" />
                ) : (
                  <Download size={13} />
                )}
                <span>大图 2.35:1</span>
              </button>
              <button
                type="button"
                className="cover-btn-secondary"
                disabled={!canExportSquare}
                onClick={() => void handleExport("square")}
              >
                {exporting === "square" ? (
                  <Loader2 size={13} className="spinning" />
                ) : (
                  <Download size={13} />
                )}
                <span>小图 1:1</span>
              </button>
              <button
                type="button"
                className="cover-btn-primary"
                disabled={!canExportCombined}
                onClick={() => void handleExport("combined")}
              >
                {exporting === "combined" ? (
                  <Loader2 size={13} className="spinning" />
                ) : (
                  <Download size={13} />
                )}
                <span>导出拼合图 3.35:1</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      <input
        ref={logoInputRef}
        type="file"
        accept="image/png,image/webp,image/svg+xml,image/*"
        style={{ display: "none" }}
        onChange={(e) => void handlePickLogo(e)}
      />
      <input
        ref={imageInputRef}
        type="file"
        accept="image/*"
        style={{ display: "none" }}
        onChange={(e) => void handlePickImage(e)}
      />
    </Modal>
  );
}
