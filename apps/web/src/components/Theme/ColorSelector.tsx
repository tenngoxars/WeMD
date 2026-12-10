import { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { Pipette, Plus, RotateCcw } from "lucide-react";

const HEX_COLOR_RE =
  /^#([0-9A-Fa-f]{3}|[0-9A-Fa-f]{4}|[0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})$/;
const KEYWORD_COLORS = new Set(["TRANSPARENT", "INHERIT", "CURRENTCOLOR"]);

interface EyeDropperCtor {
  new (): { open: () => Promise<{ sRGBHex: string }> };
}

function getEyeDropperCtor(): EyeDropperCtor | null {
  if (typeof window === "undefined") return null;
  const ctor = (window as unknown as { EyeDropper?: EyeDropperCtor })
    .EyeDropper;
  return typeof ctor === "function" ? ctor : null;
}

/**
 * 标准化颜色值：支持 3/4/6/8 位 Hex（转为大写）以及 CSS 颜色关键词
 */
function normalizeColor(color: string): string {
  if (!color) return "";
  const trimmed = color.trim();
  if (!trimmed.startsWith("#")) return trimmed.toUpperCase();

  let hex = trimmed.slice(1).toUpperCase();
  if (hex.length === 3) {
    hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2];
  } else if (hex.length === 4) {
    hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2] + hex[3] + hex[3];
  }
  return `#${hex}`;
}

function isValidColorInput(input: string): boolean {
  const trimmed = input.trim();
  if (!trimmed) return false;
  return (
    HEX_COLOR_RE.test(trimmed) || KEYWORD_COLORS.has(trimmed.toUpperCase())
  );
}

// 提取前 6 位 RGB 供 HSL 滑块初始化（支持 3/4/6/8 位 Hex）
function toSixDigitHex(color: string): string {
  const normalized = normalizeColor(color);
  if (!normalized.startsWith("#")) return "#000000";
  const hex = normalized.slice(1);
  if (hex.length === 6) return `#${hex}`;
  if (hex.length === 8) return `#${hex.slice(0, 6)}`;
  return "#000000";
}

function extractAlphaSuffix(color: string): string {
  const normalized = normalizeColor(color);
  if (normalized.startsWith("#") && normalized.length === 9) {
    return normalized.slice(7);
  }
  return "";
}

// HSL 转 Hex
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

// Hex 转 HSL
function hexToHsl(hex: string): { h: number; s: number; l: number } {
  const six = toSixDigitHex(hex);
  const result = /^#([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(six);
  if (!result) return { h: 0, s: 0, l: 0 };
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

interface ColorPreset {
  label?: string;
  value: string;
  displayColor?: string;
}

interface ColorSelectorProps {
  value: string;
  presets: (string | ColorPreset)[];
  onChange: (color: string) => void;
}

const POPOVER_WIDTH = 212;
const POPOVER_ESTIMATED_HEIGHT = 246;

export function ColorSelector({
  value,
  presets,
  onChange,
}: ColorSelectorProps) {
  const [showColorPicker, setShowColorPicker] = useState(false);
  const [tempColor, setTempColor] = useState(value);
  const [hsl, setHsl] = useState(() =>
    hexToHsl((value || "").startsWith("#") ? value : "#000000"),
  );
  const [popoverPos, setPopoverPos] = useState<{
    top: number;
    left: number;
    placement: "above" | "below";
  } | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const initialColorRef = useRef(value);

  const getResolvedColor = (val: string, items: ColorPreset[]) => {
    const normalized = normalizeColor(val);
    const match = items.find((p) => normalizeColor(p.value) === normalized);
    if (match && match.displayColor) return normalizeColor(match.displayColor);
    return normalized;
  };

  const normalizedPresets: ColorPreset[] = presets.map((p) =>
    typeof p === "string" ? { value: p } : p,
  );
  const currentValueResolved = getResolvedColor(value, normalizedPresets);

  // 基于最终显示色去重
  const uniquePresets: ColorPreset[] = [];
  const seenDisplayColors = new Set<string>();

  normalizedPresets.forEach((item) => {
    const resolved = normalizeColor(item.displayColor || item.value);
    if (!seenDisplayColors.has(resolved)) {
      seenDisplayColors.add(resolved);
      uniquePresets.push(item);
    }
  });

  const isValueInDisplayPresets = uniquePresets.some(
    (p) => normalizeColor(p.displayColor || p.value) === currentValueResolved,
  );
  const customColor =
    !currentValueResolved || isValueInDisplayPresets ? null : value;

  useEffect(() => {
    if (!showColorPicker) {
      setPopoverPos(null);
      return;
    }

    initialColorRef.current = value;
    const startColor = (value || "").startsWith("#")
      ? normalizeColor(value)
      : "#000000";
    setTempColor(startColor);
    setHsl(hexToHsl(startColor));

    if (triggerRef.current) {
      const rect = triggerRef.current.getBoundingClientRect();
      const halfWidth = POPOVER_WIDTH / 2;
      const clampedLeft = Math.max(
        halfWidth + 12,
        Math.min(
          window.innerWidth - halfWidth - 12,
          rect.left + rect.width / 2,
        ),
      );
      const canPlaceAbove = rect.top >= POPOVER_ESTIMATED_HEIGHT + 16;
      setPopoverPos({
        top: canPlaceAbove ? rect.top - 10 : rect.bottom + 10,
        left: clampedLeft,
        placement: canPlaceAbove ? "above" : "below",
      });
    }
    // 仅在打开时快照初始色与定位弹层，避免实时选色时覆盖 initialColorRef
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showColorPicker]);

  useEffect(() => {
    if (!showColorPicker) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setShowColorPicker(false);
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [showColorPicker]);

  const updateHsl = (key: "h" | "s" | "l", v: number) => {
    const newHsl = { ...hsl, [key]: v };
    setHsl(newHsl);
    const alpha = extractAlphaSuffix(tempColor);
    const newHex = `${hslToHex(newHsl.h, newHsl.s, newHsl.l)}${alpha}`;
    setTempColor(newHex);
    onChange(newHex);
  };

  const handleEyeDropper = async () => {
    const EyeDropperApi = getEyeDropperCtor();
    if (!EyeDropperApi) return;
    try {
      const result = await new EyeDropperApi().open();
      if (result?.sRGBHex) {
        const norm = normalizeColor(result.sRGBHex);
        setTempColor(norm);
        setHsl(hexToHsl(norm));
        onChange(norm);
      }
    } catch {
      // 用户取消吸管，忽略
    }
  };

  const handleRestore = () => {
    const prev = initialColorRef.current;
    onChange(prev);
    const resetColor = prev.startsWith("#")
      ? normalizeColor(prev)
      : prev || "#000000";
    setTempColor(resetColor);
    setHsl(hexToHsl(resetColor.startsWith("#") ? resetColor : "#000000"));
  };

  const transparentPattern = {
    backgroundImage:
      "linear-gradient(45deg, #d4d4d8 25%, transparent 25%), linear-gradient(-45deg, #d4d4d8 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #d4d4d8 75%), linear-gradient(-45deg, transparent 75%, #d4d4d8 75%)",
    backgroundSize: "6px 6px",
    backgroundPosition: "0 0, 0 3px, 3px -3px, -3px 0px",
    backgroundColor: "#fff",
  };

  const canConfirm = isValidColorInput(tempColor);

  return (
    <div className="designer-colors">
      {uniquePresets.map((item, idx) => {
        const itemResolved = normalizeColor(item.displayColor || item.value);
        const isActive = itemResolved === currentValueResolved;
        const isTransparent =
          itemResolved === "TRANSPARENT" || itemResolved === "";

        return (
          <button
            type="button"
            key={`${item.value}-${idx}`}
            className={`color-btn ${isActive ? "active" : ""}`}
            style={{
              backgroundColor: isTransparent ? "transparent" : itemResolved,
              ...(isTransparent ? transparentPattern : {}),
            }}
            onClick={() => onChange(item.value)}
            title={item.label || item.value}
          />
        );
      })}

      {customColor && (
        <button
          type="button"
          className="color-btn active"
          style={{
            backgroundColor: currentValueResolved.startsWith("#")
              ? currentValueResolved
              : "transparent",
            ...(currentValueResolved === "TRANSPARENT"
              ? transparentPattern
              : {}),
          }}
          onClick={() => onChange(customColor)}
          title={`自定义颜色 (${customColor})`}
        />
      )}

      <div className="custom-color-wrapper" style={{ position: "relative" }}>
        <button
          type="button"
          ref={triggerRef}
          className="color-btn custom-color-picker"
          title="选择新颜色"
          onClick={() => setShowColorPicker((prev) => !prev)}
        >
          <Plus size={14} className="plus-icon" />
        </button>

        {showColorPicker &&
          popoverPos &&
          createPortal(
            <>
              <div
                className="color-picker-mask"
                style={{ position: "fixed", inset: 0, zIndex: 2100 }}
                onClick={() => setShowColorPicker(false)}
              />
              <div
                className="custom-color-popover"
                style={{
                  position: "fixed",
                  left: `${popoverPos.left}px`,
                  ...(popoverPos.placement === "above"
                    ? {
                        bottom: `${window.innerHeight - popoverPos.top}px`,
                        top: "auto",
                      }
                    : {
                        top: `${popoverPos.top}px`,
                        bottom: "auto",
                      }),
                  transform: "translateX(-50%)",
                  zIndex: 2101,
                  margin: 0,
                }}
              >
                <div
                  className="color-preview"
                  style={{
                    ...(tempColor.toUpperCase() === "TRANSPARENT"
                      ? transparentPattern
                      : { backgroundColor: canConfirm ? tempColor : "#000" }),
                  }}
                />

                <div className="color-slider-row">
                  <span className="label">色相</span>
                  <input
                    type="range"
                    min="0"
                    max="360"
                    value={hsl.h}
                    className="hue-slider"
                    style={{
                      background:
                        "linear-gradient(to right, #f00 0%, #ff0 17%, #0f0 33%, #0ff 50%, #00f 67%, #f0f 83%, #f00 100%)",
                    }}
                    onChange={(e) =>
                      updateHsl("h", parseInt(e.target.value, 10))
                    }
                  />
                </div>

                <div className="color-slider-row">
                  <span className="label">饱和</span>
                  <input
                    type="range"
                    min="0"
                    max="100"
                    value={hsl.s}
                    className="saturation-slider"
                    style={{
                      background: `linear-gradient(to right, hsl(${hsl.h}, 0%, ${hsl.l}%), hsl(${hsl.h}, 100%, ${hsl.l}%))`,
                    }}
                    onChange={(e) =>
                      updateHsl("s", parseInt(e.target.value, 10))
                    }
                  />
                </div>

                <div className="color-slider-row">
                  <span className="label">亮度</span>
                  <input
                    type="range"
                    min="0"
                    max="100"
                    value={hsl.l}
                    className="lightness-slider"
                    style={{
                      background: `linear-gradient(to right, #000 0%, hsl(${hsl.h}, ${hsl.s}%, 50%) 50%, #fff 100%)`,
                    }}
                    onChange={(e) =>
                      updateHsl("l", parseInt(e.target.value, 10))
                    }
                  />
                </div>

                <div className="color-hex-row">
                  <input
                    type="text"
                    value={tempColor}
                    placeholder="#07C160"
                    onChange={(e) => {
                      const v = e.target.value;
                      setTempColor(v);
                      const trimmed = v.trim();
                      if (isValidColorInput(trimmed)) {
                        if (HEX_COLOR_RE.test(trimmed)) {
                          setHsl(hexToHsl(trimmed));
                        }
                        onChange(
                          trimmed.startsWith("#")
                            ? normalizeColor(trimmed)
                            : trimmed.toLowerCase(),
                        );
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === "Escape") {
                        e.stopPropagation();
                        setShowColorPicker(false);
                      }
                    }}
                  />
                  {Boolean(getEyeDropperCtor()) && (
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
                  {value !== initialColorRef.current && (
                    <button
                      type="button"
                      className="ds-popover-icon-btn"
                      title="还原打开前的颜色"
                      aria-label="还原颜色"
                      onClick={handleRestore}
                    >
                      <RotateCcw size={12} />
                    </button>
                  )}
                </div>
              </div>
            </>,
            document.body,
          )}
      </div>
    </div>
  );
}
