import { memo, useEffect, useState } from "react";
import { Check, Loader2, Sparkles } from "lucide-react";
import { ThinkingTrace } from "../../common";

export type CoverViewMode = "canvas" | "feed";

interface AiCoverPreviewStageProps {
  viewMode: CoverViewMode;
  articleTitle: string;
  largePreviewUrl: string | null;
  squarePreviewUrl: string | null;
  running: boolean;
  runStartedAt: number | null;
  hasRawOutput: boolean;
  hasLargeStart: boolean;
  hasLargeDone: boolean;
  hasSquareStart: boolean;
  hasSquareDone: boolean;
  thinking: boolean;
  reasoning: string;
  thinkingMs: number;
  errorMessage: string | null;
  showSettingsLink: boolean;
  onOpenAiSettings: () => void;
}

/** 独立叶子计时器：仅重绘自身文本，不触发整棵弹窗树每 200ms 重渲染 */
export function ElapsedTimer({
  startedAt,
  className,
}: {
  startedAt: number | null;
  className?: string;
}) {
  const [elapsedMs, setElapsedMs] = useState(0);

  useEffect(() => {
    if (!startedAt) {
      setElapsedMs(0);
      return;
    }
    setElapsedMs(Math.max(0, Date.now() - startedAt));
    const id = window.setInterval(() => {
      setElapsedMs(Math.max(0, Date.now() - startedAt));
    }, 200);
    return () => window.clearInterval(id);
  }, [startedAt]);

  return <span className={className}>{(elapsedMs / 1000).toFixed(1)}s</span>;
}

function StepBadge({
  label,
  status,
}: {
  label: string;
  status: "done" | "active" | "pending";
}) {
  return (
    <span className={`cover-step is-${status}`}>
      {status === "done" ? (
        <Check size={12} strokeWidth={2.4} />
      ) : status === "active" ? (
        <Loader2 size={12} className="spinning" />
      ) : (
        <span className="cover-step-dot" aria-hidden="true" />
      )}
      <span>{label}</span>
    </span>
  );
}

export const AiCoverPreviewStage = memo(function AiCoverPreviewStage({
  viewMode,
  articleTitle,
  largePreviewUrl,
  squarePreviewUrl,
  running,
  runStartedAt,
  hasRawOutput,
  hasLargeStart,
  hasLargeDone,
  hasSquareStart,
  hasSquareDone,
  thinking,
  reasoning,
  thinkingMs,
  errorMessage,
  showSettingsLink,
  onOpenAiSettings,
}: AiCoverPreviewStageProps) {
  const displayTitle = articleTitle.trim() || "公众号文章标题预览";

  const step1 =
    hasLargeStart || hasLargeDone || hasRawOutput ? "done" : "active";
  const step2 = hasLargeDone ? "done" : step1 === "done" ? "active" : "pending";
  const step3 = hasSquareDone
    ? "done"
    : hasLargeDone || hasSquareStart
      ? "active"
      : "pending";

  const progressBanner = (running || Boolean(reasoning.trim())) && (
    <div className="cover-progress-panel">
      {running && (
        <div className="cover-progress-row">
          <div className="cover-steps">
            <StepBadge label="构思方案" status={step1} />
            <span className="cover-step-sep" aria-hidden="true">
              →
            </span>
            <StepBadge label="绘制大图" status={step2} />
            <span className="cover-step-sep" aria-hidden="true">
              →
            </span>
            <StepBadge label="绘制小图" status={step3} />
          </div>
          <ElapsedTimer
            startedAt={runStartedAt}
            className="cover-progress-metric"
          />
        </div>
      )}
      <ThinkingTrace
        text={reasoning}
        active={running && thinking}
        durationMs={thinkingMs}
      />
      {running && thinking && thinkingMs > 20000 && (
        <div className="cover-slow-hint">
          深度构思耗时较长，如需快速出图可在左侧关闭「深度构思」
        </div>
      )}
    </div>
  );

  if (errorMessage && !largePreviewUrl) {
    return (
      <div className="cover-stage-empty">
        <p className="cover-error-text">{errorMessage}</p>
        {showSettingsLink && (
          <button
            type="button"
            className="cover-link-btn"
            onClick={onOpenAiSettings}
          >
            打开 AI 设置检查配置
          </button>
        )}
      </div>
    );
  }

  if (!largePreviewUrl && !running) {
    return (
      <div className="cover-stage-empty">
        <div className="cover-ghost-set" aria-hidden="true">
          <div className="cover-ghost-large">
            <Sparkles size={18} />
            <span>2.35 : 1 头条大图</span>
          </div>
          <div className="cover-ghost-square">
            <span>1 : 1</span>
          </div>
        </div>
        <div className="cover-empty-copy">
          <p className="cover-empty-title">由当前文本模型绘制 SVG 矢量封面</p>
          <p className="cover-empty-hint">
            擅长文字排版与矢量图形，如需写实画面可在左侧上传配图
          </p>
        </div>
      </div>
    );
  }

  const inlineErrorBanner = errorMessage && (
    <div className="cover-inline-error">
      <span>{errorMessage}</span>
      {showSettingsLink && (
        <button
          type="button"
          className="cover-link-btn"
          onClick={onOpenAiSettings}
        >
          AI 设置
        </button>
      )}
    </div>
  );

  if (viewMode === "feed") {
    return (
      <div className="cover-canvas-stage">
        {progressBanner}
        {inlineErrorBanner}
        <div className="cover-feed-stage">
          <div
            className={`cover-feed-card${running && !hasLargeDone ? " is-updating" : ""}`}
          >
            <div className="cover-feed-hero">
              {largePreviewUrl ? (
                <img
                  src={largePreviewUrl}
                  alt="头条封面预览"
                  className="cover-svg-img"
                  draggable={false}
                />
              ) : (
                <div className="cover-loading-box">
                  <Loader2 size={18} className="spinning" />
                  <span>
                    {step2 === "active"
                      ? "正在绘制头条大图…"
                      : "正在构思封面方案…"}
                  </span>
                </div>
              )}
              <div className="cover-feed-hero-title">{displayTitle}</div>
            </div>

            <div className="cover-feed-subrow">
              <div className="cover-feed-subtext">
                <span className="cover-feed-sublabel">
                  转发卡片 / 次条缩略图
                </span>
                <span className="cover-feed-subtitle">{displayTitle}</span>
              </div>
              <div className="cover-feed-thumb">
                {squarePreviewUrl ? (
                  <img
                    src={squarePreviewUrl}
                    alt="1:1 分享小图预览"
                    className="cover-svg-img"
                    draggable={false}
                  />
                ) : running ? (
                  <Loader2 size={14} className="spinning" />
                ) : (
                  <span className="cover-thumb-missing">缺图</span>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="cover-canvas-stage">
      {progressBanner}
      {inlineErrorBanner}

      <div className="cover-canvas-block">
        <div className="cover-canvas-meta">
          <span>2.35 : 1 头条大图</span>
          <span>2350 × 1000 px</span>
        </div>
        <div
          className={`cover-frame-large${running && !hasLargeDone ? " is-updating" : ""}`}
        >
          {largePreviewUrl ? (
            <img
              src={largePreviewUrl}
              alt="2.35:1 头条封面"
              className="cover-svg-img"
              draggable={false}
            />
          ) : (
            <div className="cover-loading-box">
              <Loader2 size={18} className="spinning" />
              <span>
                {step2 === "active"
                  ? "正在绘制 2.35:1 头条大图…"
                  : thinking
                    ? "AI 正在构思配色与构图（可点上方展开思考过程）"
                    : "正在连接模型并分析文章内容…"}
              </span>
            </div>
          )}
        </div>
      </div>

      <div className="cover-square-row">
        <div
          className={`cover-frame-square${running && !hasSquareDone ? " is-updating" : ""}`}
        >
          {squarePreviewUrl ? (
            <img
              src={squarePreviewUrl}
              alt="1:1 分享小图"
              className="cover-svg-img"
              draggable={false}
            />
          ) : running ? (
            <div className="cover-loading-box is-compact">
              <Loader2 size={15} className="spinning" />
              <span>{step3 === "active" ? "绘制小图…" : "等待大图"}</span>
            </div>
          ) : (
            <div className="cover-loading-box is-compact">
              <span>未生成小图</span>
            </div>
          )}
        </div>
        <div className="cover-square-info">
          <div className="cover-square-title">1 : 1 分享小图</div>
          <div className="cover-square-desc">
            1000 × 1000 px ·
            微信转发卡片与次条缩略图，与大图共用配色，导出拼合图时自动拼在右侧（3.35:1）。
          </div>
        </div>
      </div>
    </div>
  );
});
