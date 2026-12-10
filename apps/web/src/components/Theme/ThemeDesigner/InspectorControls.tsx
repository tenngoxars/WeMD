import {
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { ChevronRight, Minus, Pipette, Plus, RotateCcw } from "lucide-react";
import { Switch } from "../../common";
import { tintHexOnWhite } from "./themeModel";
import { DesignerPrimaryColorContext } from "./designerContext";
import "./InspectorControls.css";

const HEX_COLOR_RE =
  /^#([0-9A-Fa-f]{3}|[0-9A-Fa-f]{4}|[0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})$/;

interface EyeDropperResult {
  sRGBHex: string;
}

interface EyeDropperCtor {
  new (): { open: () => Promise<EyeDropperResult> };
}

function getEyeDropperCtor(): EyeDropperCtor | null {
  if (typeof window === "undefined") return null;
  const ctor = (window as unknown as { EyeDropper?: EyeDropperCtor })
    .EyeDropper;
  return typeof ctor === "function" ? ctor : null;
}

function normalizeHex(color: string): string {
  const trimmed = (color || "").trim();
  if (!trimmed.startsWith("#")) return trimmed;
  let hex = trimmed.slice(1).toUpperCase();
  if (hex.length === 3) {
    hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2];
  } else if (hex.length === 4) {
    hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2] + hex[3] + hex[3];
  }
  return `#${hex}`;
}

function hslToHex(h: number, s: number, l: number): string {
  l /= 100;
  const a = (s * Math.min(l, 1 - l)) / 100;
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    const color = l - a * Math.max(Math.min(k - 3, 9 - k, 1), -1);
    return Math.round(255 * color)
      .toString(16)
      .padStart(2, "0");
  };
  return `#${f(0)}${f(8)}${f(4)}`.toUpperCase();
}

function hexToHsl(hex: string): { h: number; s: number; l: number } {
  const normalized = normalizeHex(hex);
  const six =
    normalized.startsWith("#") && normalized.length >= 7
      ? normalized.slice(0, 7)
      : "#333333";
  const result = /^#([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(six);
  if (!result) return { h: 0, s: 0, l: 20 };
  const r = parseInt(result[1], 16) / 255;
  const g = parseInt(result[2], 16) / 255;
  const b = parseInt(result[3], 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r:
        h = (g - b) / d + (g < b ? 6 : 0);
        break;
      case g:
        h = (b - r) / d + 2;
        break;
      case b:
        h = (r - g) / d + 4;
        break;
    }
    h /= 6;
  }

  return {
    h: Math.round(h * 360),
    s: Math.round(s * 100),
    l: Math.round(l * 100),
  };
}

interface SwitchRowProps {
  label: string;
  ariaLabel?: string;
  checked: boolean;
  disabled?: boolean;
  title?: string;
  onChange: (checked: boolean) => void;
}

/**
 * 整行可点击的开关行（点击文字与开关均生效，符合原生设置面板直觉）
 */
export function SwitchRow({
  label,
  ariaLabel,
  checked,
  disabled = false,
  title,
  onChange,
}: SwitchRowProps) {
  return (
    <label
      className={`ds-switch-item ds-switch-row ${disabled ? "disabled" : ""}`}
      title={title}
    >
      <span className="ds-label">{label}</span>
      <Switch
        label={ariaLabel || label}
        checked={checked}
        disabled={disabled}
        onChange={onChange}
      />
    </label>
  );
}

interface NumberStepperProps {
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  label: string;
  disabled?: boolean;
  onChange: (value: number) => void;
}

/**
 * 紧凑数值步进器：支持点击步进、长按连发、左右拖拽微调（Figma 手感）与直接键入
 */
export function NumberStepper({
  value,
  min,
  max,
  step = 1,
  unit = "",
  label,
  disabled = false,
  onChange,
}: NumberStepperProps) {
  const decimals = step < 1 ? (step.toString().split(".")[1]?.length ?? 2) : 0;
  const clamp = (n: number) => {
    const clamped = Math.min(max, Math.max(min, n));
    return decimals > 0
      ? Number(clamped.toFixed(decimals))
      : Math.round(clamped);
  };

  const formatValue = (n: number) =>
    decimals > 0 ? n.toFixed(decimals).replace(/\.?0+$/, "") : String(n);

  const [draft, setDraft] = useState(() => formatValue(value));
  const [editing, setEditing] = useState(false);
  const [scrubbing, setScrubbing] = useState(false);

  const valueRef = useRef(value);
  const onChangeRef = useRef(onChange);
  const holdTimeoutRef = useRef<number | null>(null);
  const holdIntervalRef = useRef<number | null>(null);
  const scrubCleanupRef = useRef<(() => void) | null>(null);
  const skipBlurCommitRef = useRef(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    valueRef.current = value;
    onChangeRef.current = onChange;
  });

  useEffect(() => {
    if (!editing) {
      setDraft(formatValue(value));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, editing]);

  const stopHold = () => {
    if (holdTimeoutRef.current !== null) {
      window.clearTimeout(holdTimeoutRef.current);
      holdTimeoutRef.current = null;
    }
    if (holdIntervalRef.current !== null) {
      window.clearInterval(holdIntervalRef.current);
      holdIntervalRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      stopHold();
      scrubCleanupRef.current?.();
      scrubCleanupRef.current = null;
    };
  }, []);

  const stepOnce = (delta: number) => {
    const next = clamp(valueRef.current + delta);
    if (next !== valueRef.current) {
      valueRef.current = next;
      onChangeRef.current(next);
    }
  };

  const startHold = (delta: number) => {
    if (disabled) return;
    stepOnce(delta);
    stopHold();
    holdTimeoutRef.current = window.setTimeout(() => {
      holdIntervalRef.current = window.setInterval(() => {
        stepOnce(delta);
      }, 65);
    }, 340);
  };

  const commitDraft = () => {
    setEditing(false);
    const parsed = Number.parseFloat(draft);
    if (Number.isFinite(parsed)) {
      const next = clamp(parsed);
      onChange(next);
      setDraft(formatValue(next));
    } else {
      setDraft(formatValue(value));
    }
  };

  // 左右拖拽连续调值（拖动超过 4px 进入拖拽态；否则视为普通点击进入编辑）
  const handleScrubPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled || editing || e.button !== 0) return;
    scrubCleanupRef.current?.();
    const startX = e.clientX;
    const startVal = valueRef.current;
    let moved = false;

    const handleMove = (moveEvent: PointerEvent) => {
      const dx = moveEvent.clientX - startX;
      if (!moved && Math.abs(dx) > 4) {
        moved = true;
        setScrubbing(true);
        document.body.style.cursor = "ew-resize";
        document.body.style.userSelect = "none";
      }
      if (moved) {
        const steps = Math.trunc(dx / 6);
        const next = clamp(startVal + steps * step);
        if (next !== valueRef.current) {
          valueRef.current = next;
          onChangeRef.current(next);
        }
      }
    };

    const cleanup = () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleUp);
      if (moved) {
        setScrubbing(false);
        document.body.style.cursor = "";
        document.body.style.userSelect = "";
      }
      if (scrubCleanupRef.current === cleanup) {
        scrubCleanupRef.current = null;
      }
    };

    const handleUp = () => {
      const wasMoved = moved;
      cleanup();
      if (!wasMoved) {
        inputRef.current?.focus();
      }
    };

    scrubCleanupRef.current = cleanup;
    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    window.addEventListener("pointercancel", handleUp);
  };

  return (
    <div
      className={`ds-stepper ${disabled ? "disabled" : ""} ${scrubbing ? "scrubbing" : ""}`}
      role="group"
      aria-label={label}
    >
      <button
        type="button"
        className="ds-stepper-btn"
        disabled={disabled || value <= min}
        onPointerDown={(e) => {
          if (e.button === 0) startHold(-step);
        }}
        onPointerUp={stopHold}
        onPointerLeave={stopHold}
        onPointerCancel={stopHold}
        onClick={(e) => {
          // 仅键盘激活（detail === 0）走 onClick，鼠标/触摸已由 onPointerDown 处理
          if (e.detail === 0) stepOnce(-step);
        }}
        aria-label={`减少${label}`}
      >
        <Minus size={11} />
      </button>
      <div
        className="ds-stepper-input-wrap"
        onPointerDown={handleScrubPointerDown}
        title="点击输入数值，或按住左右拖动微调"
      >
        <input
          ref={inputRef}
          type="text"
          inputMode="decimal"
          className="ds-stepper-input"
          style={{ width: `${Math.max(2, draft.length + 0.5)}ch` }}
          aria-label={label}
          disabled={disabled}
          value={draft}
          onFocus={(e) => {
            setEditing(true);
            e.target.select();
          }}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => {
            if (skipBlurCommitRef.current) {
              skipBlurCommitRef.current = false;
              return;
            }
            commitDraft();
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.currentTarget.blur();
            } else if (e.key === "Escape") {
              e.preventDefault();
              e.stopPropagation();
              e.nativeEvent.stopImmediatePropagation();
              skipBlurCommitRef.current = true;
              setEditing(false);
              setDraft(formatValue(value));
              e.currentTarget.blur();
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              const next = clamp(value + step);
              setDraft(formatValue(next));
              onChange(next);
            } else if (e.key === "ArrowDown") {
              e.preventDefault();
              const next = clamp(value - step);
              setDraft(formatValue(next));
              onChange(next);
            }
          }}
        />
        {unit && <span className="ds-stepper-unit">{unit}</span>}
      </div>
      <button
        type="button"
        className="ds-stepper-btn"
        disabled={disabled || value >= max}
        onPointerDown={(e) => {
          if (e.button === 0) startHold(step);
        }}
        onPointerUp={stopHold}
        onPointerLeave={stopHold}
        onPointerCancel={stopHold}
        onClick={(e) => {
          if (e.detail === 0) stepOnce(step);
        }}
        aria-label={`增加${label}`}
      >
        <Plus size={11} />
      </button>
    </div>
  );
}

interface CompactColorInputProps {
  value: string;
  /** 当 value 为空 / inherit / currentColor 时用于色点兜底展示 */
  fallbackColor?: string;
  fallbackLabel?: string;
  presets?: string[];
  allowInherit?: boolean;
  inheritValue?: string;
  inheritLabel?: string;
  disabled?: boolean;
  label: string;
  onChange: (color: string) => void;
}

const DEFAULT_SWATCH_PRESETS = [
  "#111827",
  "#374151",
  "#6B7280",
  "#2563EB",
  "#B83B2A",
  "#D97706",
];

const POPOVER_WIDTH = 224;
const POPOVER_HEIGHT = 286;

const TRANSPARENT_BG = {
  backgroundImage:
    "linear-gradient(45deg, #d4d4d8 25%, transparent 25%), linear-gradient(-45deg, #d4d4d8 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #d4d4d8 75%), linear-gradient(-45deg, transparent 75%, #d4d4d8 75%)",
  backgroundSize: "6px 6px",
  backgroundPosition: "0 0, 0 3px, 3px -3px, -3px 0px",
  backgroundColor: "#fff",
};

/**
 * 紧凑色块选择器：自动置顶当前主题色，支持实时取色、屏幕吸管与一键还原
 */
export function CompactColorInput({
  value,
  fallbackColor = "#333333",
  fallbackLabel = "默认",
  presets = DEFAULT_SWATCH_PRESETS,
  allowInherit = false,
  inheritValue = "inherit",
  inheritLabel = "跟随默认",
  disabled = false,
  label,
  onChange,
}: CompactColorInputProps) {
  const primaryColor = useContext(DesignerPrimaryColorContext);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{
    top: number;
    left: number;
    placement: "above" | "below";
  } | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const initialValueRef = useRef(value);

  const mergedPresets = useMemo(() => {
    const candidates = [
      primaryColor,
      tintHexOnWhite(primaryColor, 0.14),
      ...presets,
    ];
    const seen = new Set<string>();
    const result: string[] = [];
    for (const c of candidates) {
      const norm = normalizeHex(c).toUpperCase();
      if (norm.startsWith("#") && !seen.has(norm)) {
        seen.add(norm);
        result.push(norm);
      }
      if (result.length >= 8) break;
    }
    return result;
  }, [primaryColor, presets]);

  const raw = (value || "").trim();
  const isKeyword =
    !raw ||
    raw.toLowerCase() === "inherit" ||
    raw.toLowerCase() === "currentcolor";
  const isTransparent = raw.toLowerCase() === "transparent";
  const displayHex = isKeyword
    ? fallbackColor
    : isTransparent
      ? "transparent"
      : normalizeHex(raw);

  const [tempHex, setTempHex] = useState(
    displayHex.startsWith("#") ? displayHex : fallbackColor,
  );
  const [hsl, setHsl] = useState(() =>
    hexToHsl(displayHex.startsWith("#") ? displayHex : fallbackColor),
  );

  useEffect(() => {
    if (!open) {
      setPos(null);
      return;
    }
    initialValueRef.current = value;
    const startHex = displayHex.startsWith("#") ? displayHex : fallbackColor;
    setTempHex(startHex);
    setHsl(hexToHsl(startHex));

    if (triggerRef.current) {
      const rect = triggerRef.current.getBoundingClientRect();
      const half = POPOVER_WIDTH / 2;
      const clampedLeft = Math.max(
        half + 12,
        Math.min(window.innerWidth - half - 12, rect.left + rect.width / 2),
      );
      const above = rect.top >= POPOVER_HEIGHT + 16;
      setPos({
        top: above ? rect.top - 8 : rect.bottom + 8,
        left: clampedLeft,
        placement: above ? "above" : "below",
      });
    }
    // 仅在打开瞬间快照初始值并定位弹层
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [open]);

  const updateHsl = (key: "h" | "s" | "l", v: number) => {
    const next = { ...hsl, [key]: v };
    setHsl(next);
    const hex = hslToHex(next.h, next.s, next.l);
    setTempHex(hex);
    onChange(hex);
  };

  const handleEyeDropper = async () => {
    const EyeDropperApi = getEyeDropperCtor();
    if (!EyeDropperApi) return;
    try {
      const result = await new EyeDropperApi().open();
      if (result?.sRGBHex) {
        const norm = normalizeHex(result.sRGBHex);
        setTempHex(norm);
        setHsl(hexToHsl(norm));
        onChange(norm);
      }
    } catch {
      // 用户按 Esc 取消吸管，忽略
    }
  };

  const displayText = isKeyword
    ? fallbackLabel
    : isTransparent
      ? "透明"
      : displayHex.toUpperCase();
  const supportsEyeDropper = Boolean(getEyeDropperCtor());
  const hasChangedSinceOpen = open && value !== initialValueRef.current;

  return (
    <>
      <button
        type="button"
        ref={triggerRef}
        disabled={disabled}
        className={`ds-color-chip ${disabled ? "disabled" : ""}`}
        aria-label={label}
        title={`${label}：${displayText}`}
        onClick={() => setOpen((prev) => !prev)}
      >
        <span
          className="ds-color-chip-dot"
          style={
            isTransparent ? TRANSPARENT_BG : { backgroundColor: displayHex }
          }
        />
        <span className="ds-color-chip-text">{displayText}</span>
      </button>

      {open &&
        pos &&
        createPortal(
          <>
            <div className="color-picker-mask" onClick={() => setOpen(false)} />
            <div
              className={`ds-compact-popover placement-${pos.placement}`}
              style={{ top: pos.top, left: pos.left }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="ds-popover-swatches">
                {mergedPresets.map((norm, idx) => {
                  const active =
                    !isKeyword &&
                    normalizeHex(value).toUpperCase() === norm.toUpperCase();
                  return (
                    <button
                      type="button"
                      key={norm}
                      className={`ds-mini-swatch ${active ? "active" : ""}`}
                      style={{ backgroundColor: norm }}
                      title={
                        idx === 0
                          ? `当前主题色 (${norm})`
                          : idx === 1
                            ? `主题浅色 (${norm})`
                            : norm
                      }
                      onClick={() => {
                        setTempHex(norm);
                        setHsl(hexToHsl(norm));
                        onChange(norm);
                      }}
                    />
                  );
                })}
              </div>

              <div className="hsl-sliders">
                <div className="slider-row">
                  <span>色相</span>
                  <input
                    type="range"
                    min="0"
                    max="360"
                    value={hsl.h}
                    className="hue-slider"
                    onChange={(e) => updateHsl("h", Number(e.target.value))}
                  />
                </div>
                <div className="slider-row">
                  <span>饱和</span>
                  <input
                    type="range"
                    min="0"
                    max="100"
                    value={hsl.s}
                    className="sat-slider"
                    style={{
                      background: `linear-gradient(to right, hsl(${hsl.h}, 0%, ${hsl.l}%), hsl(${hsl.h}, 100%, ${hsl.l}%))`,
                    }}
                    onChange={(e) => updateHsl("s", Number(e.target.value))}
                  />
                </div>
                <div className="slider-row">
                  <span>亮度</span>
                  <input
                    type="range"
                    min="0"
                    max="100"
                    value={hsl.l}
                    className="light-slider"
                    style={{
                      background: `linear-gradient(to right, #000, hsl(${hsl.h}, ${hsl.s}%, 50%), #fff)`,
                    }}
                    onChange={(e) => updateHsl("l", Number(e.target.value))}
                  />
                </div>
              </div>

              <div className="color-hex-row">
                <input
                  type="text"
                  value={tempHex}
                  onChange={(e) => {
                    const next = e.target.value;
                    setTempHex(next);
                    if (HEX_COLOR_RE.test(next.trim())) {
                      const norm = normalizeHex(next.trim());
                      setHsl(hexToHsl(norm));
                      onChange(norm);
                    }
                  }}
                  placeholder="#000000"
                  maxLength={9}
                />
                {supportsEyeDropper && (
                  <button
                    type="button"
                    className="ds-popover-icon-btn"
                    title="屏幕吸管取色"
                    aria-label="屏幕吸管取色"
                    onClick={() => void handleEyeDropper()}
                  >
                    <Pipette size={13} />
                  </button>
                )}
                {hasChangedSinceOpen && (
                  <button
                    type="button"
                    className="ds-popover-icon-btn"
                    title="还原打开前的颜色"
                    aria-label="还原颜色"
                    onClick={() => {
                      const prev = initialValueRef.current;
                      onChange(prev);
                      const resetHex = prev.startsWith("#")
                        ? normalizeHex(prev)
                        : fallbackColor;
                      setTempHex(resetHex);
                      setHsl(hexToHsl(resetHex));
                    }}
                  >
                    <RotateCcw size={12} />
                  </button>
                )}
                {allowInherit && (
                  <button
                    type="button"
                    className="ds-popover-reset"
                    onClick={() => {
                      onChange(inheritValue);
                      setOpen(false);
                    }}
                  >
                    {inheritLabel}
                  </button>
                )}
              </div>
            </div>
          </>,
          document.body,
        )}
    </>
  );
}

interface DisclosureProps {
  title: string;
  summary?: string;
  defaultOpen?: boolean;
  /** 外部强制展开触发序号（如预览区点击跳转时自动展开） */
  openSignal?: number;
  children: ReactNode;
}

/**
 * 渐进披露折叠区：默认低调一行 + 实时摘要，点开平滑展示精细参数
 */
export function Disclosure({
  title,
  summary,
  defaultOpen = false,
  openSignal,
  children,
}: DisclosureProps) {
  const [open, setOpen] = useState(defaultOpen);

  useEffect(() => {
    if (openSignal && openSignal > 0) {
      setOpen(true);
    }
  }, [openSignal]);

  return (
    <div className={`ds-disclosure ${open ? "open" : ""}`}>
      <button
        type="button"
        className="ds-disclosure-trigger"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
      >
        <span className="ds-disclosure-left">
          <ChevronRight size={13} className="ds-disclosure-chevron" />
          <span className="ds-disclosure-title">{title}</span>
        </span>
        {summary && !open && (
          <span className="ds-disclosure-summary">{summary}</span>
        )}
      </button>
      {open && <div className="ds-disclosure-body">{children}</div>}
    </div>
  );
}
