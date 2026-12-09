import type { Dispatch, SetStateAction } from "react";
import { Plus, Trash2, Upload } from "lucide-react";
import { Switch } from "../common/Switch";
import type {
  ExpandFormState,
  FlipFormState,
  QuizFormState,
  SwitchFormState,
} from "./svgMotionMarkdown";

interface ExpandFormProps {
  value: ExpandFormState;
  onChange: Dispatch<SetStateAction<ExpandFormState>>;
  uploading: boolean;
  onUpload: (slot: string, apply: (url: string) => void) => void;
}

export function ExpandMotionForm({
  value,
  onChange,
  uploading,
  onUpload,
}: ExpandFormProps) {
  return (
    <>
      <div className="svg-motion-seg">
        <button
          type="button"
          className={value.mode === "image" ? "active" : ""}
          onClick={() => onChange((s) => ({ ...s, mode: "image" }))}
        >
          图片
        </button>
        <button
          type="button"
          className={value.mode === "text" ? "active" : ""}
          onClick={() => onChange((s) => ({ ...s, mode: "text" }))}
        >
          文字卡片
        </button>
      </div>

      {value.mode === "image" ? (
        <>
          <label className="svg-motion-field">
            <span>封面图</span>
            <div className="svg-motion-input-row">
              <input
                value={value.image1}
                onChange={(e) =>
                  onChange((s) => ({ ...s, image1: e.target.value }))
                }
                placeholder="图片链接，或点击右侧上传"
              />
              <button
                type="button"
                className="svg-motion-icon-btn"
                disabled={uploading}
                onClick={() =>
                  onUpload("expand1", (url) =>
                    onChange((s) => ({ ...s, image1: url })),
                  )
                }
                title="上传图片"
              >
                <Upload size={14} />
              </button>
            </div>
          </label>
          <label className="svg-motion-field">
            <span>展开图（选填）</span>
            <div className="svg-motion-input-row">
              <input
                value={value.image2}
                onChange={(e) =>
                  onChange((s) => ({ ...s, image2: e.target.value }))
                }
                placeholder="留空则按单张长图展开"
              />
              <button
                type="button"
                className="svg-motion-icon-btn"
                disabled={uploading}
                onClick={() =>
                  onUpload("expand2", (url) =>
                    onChange((s) => ({ ...s, image2: url })),
                  )
                }
                title="上传图片"
              >
                <Upload size={14} />
              </button>
            </div>
          </label>
          {!value.image2.trim() && (
            <label className="svg-motion-field">
              <span>收起时露出：{Math.round(value.revealRatio * 100)}%</span>
              <input
                type="range"
                min={25}
                max={70}
                step={5}
                value={Math.round(value.revealRatio * 100)}
                onChange={(e) =>
                  onChange((s) => ({
                    ...s,
                    revealRatio: Number(e.target.value) / 100,
                  }))
                }
              />
            </label>
          )}
        </>
      ) : (
        <>
          <label className="svg-motion-field">
            <span>标题</span>
            <input
              value={value.title}
              onChange={(e) =>
                onChange((s) => ({ ...s, title: e.target.value }))
              }
            />
          </label>
          <label className="svg-motion-field">
            <span>小标签（选填）</span>
            <input
              value={value.tag}
              placeholder="留空不显示"
              onChange={(e) => onChange((s) => ({ ...s, tag: e.target.value }))}
            />
          </label>
          <label className="svg-motion-field">
            <span>正文</span>
            <textarea
              rows={4}
              value={value.body}
              placeholder="支持换行"
              onChange={(e) =>
                onChange((s) => ({ ...s, body: e.target.value }))
              }
            />
          </label>
        </>
      )}

      <div className="svg-motion-field">
        <span>速度</span>
        <div className="svg-motion-seg">
          {(
            [
              ["fast", "快"],
              ["normal", "适中"],
              ["slow", "慢"],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              className={value.speed === val ? "active" : ""}
              onClick={() => onChange((s) => ({ ...s, speed: val }))}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="svg-motion-switch-row">
        <span>展开提示</span>
        <Switch
          checked={value.showHint}
          onChange={(checked) => onChange((s) => ({ ...s, showHint: checked }))}
          label="展开提示"
        />
      </div>
      {value.mode === "image" && (
        <div className="svg-motion-switch-row">
          <span>圆角</span>
          <Switch
            checked={!value.borderless}
            onChange={(checked) =>
              onChange((s) => ({ ...s, borderless: !checked }))
            }
            label="圆角"
          />
        </div>
      )}
    </>
  );
}

interface SwitchFormProps {
  value: SwitchFormState;
  onChange: Dispatch<SetStateAction<SwitchFormState>>;
  uploading: boolean;
  onUpload: (slot: string, apply: (url: string) => void) => void;
}

export function SwitchMotionForm({
  value,
  onChange,
  uploading,
  onUpload,
}: SwitchFormProps) {
  return (
    <>
      <div className="svg-motion-field">
        <span>切换方式</span>
        <div className="svg-motion-seg">
          <button
            type="button"
            className={value.transition === "slide" ? "active" : ""}
            onClick={() => onChange((s) => ({ ...s, transition: "slide" }))}
          >
            左滑
          </button>
          <button
            type="button"
            className={value.transition === "fade" ? "active" : ""}
            onClick={() => onChange((s) => ({ ...s, transition: "fade" }))}
          >
            淡入
          </button>
        </div>
      </div>

      {value.transition === "fade" ? (
        <div className="svg-motion-field">
          <span>底部指示</span>
          <div className="svg-motion-seg">
            {(
              [
                ["none", "无"],
                ["dots", "圆点"],
                ["counter", "页码"],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                className={value.indicator === val ? "active" : ""}
                onClick={() => onChange((s) => ({ ...s, indicator: val }))}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <p className="svg-motion-hint-note">
          左滑为纯图展示；如需圆点或页码，可切换为「淡入」。
        </p>
      )}

      <div className="svg-motion-field">
        <span>图片</span>
        <div className="svg-motion-list">
          {value.frames.map((frame, idx) => (
            <div key={idx} className="svg-motion-input-row">
              <input
                value={frame.src}
                placeholder={`图 ${idx + 1} 链接`}
                onChange={(e) => {
                  const nextSrc = e.target.value;
                  onChange((s) => ({
                    ...s,
                    frames: s.frames.map((item, i) =>
                      i === idx ? { ...item, src: nextSrc } : item,
                    ),
                  }));
                }}
              />
              <button
                type="button"
                className="svg-motion-icon-btn"
                disabled={uploading}
                onClick={() =>
                  onUpload(`switch-${idx}`, (url) => {
                    onChange((s) => {
                      const next = [...s.frames];
                      if (!next[idx]) return s;
                      next[idx] = { ...next[idx], src: url };
                      return { ...s, frames: next };
                    });
                  })
                }
                title="上传图片"
              >
                <Upload size={14} />
              </button>
              {value.frames.length > 2 && (
                <button
                  type="button"
                  className="svg-motion-icon-btn"
                  disabled={uploading}
                  onClick={() =>
                    onChange((s) => ({
                      ...s,
                      frames: s.frames.filter((_, i) => i !== idx),
                    }))
                  }
                  title="删除"
                >
                  <Trash2 size={14} />
                </button>
              )}
            </div>
          ))}
          {value.frames.length < 6 && (
            <button
              type="button"
              className="svg-motion-add-btn"
              onClick={() =>
                onChange((s) => ({
                  ...s,
                  frames: [
                    ...s.frames,
                    {
                      alt: `图 ${s.frames.length + 1}`,
                      src: "https://img.wemd.app/example.jpg",
                    },
                  ],
                }))
              }
            >
              <Plus size={14} />
              <span>添加图片</span>
            </button>
          )}
        </div>
      </div>

      <div className="svg-motion-switch-row">
        <span>循环切换</span>
        <Switch
          checked={value.cycles === 2}
          onChange={(checked) =>
            onChange((s) => ({ ...s, cycles: checked ? 2 : 1 }))
          }
          label="循环切换"
        />
      </div>

      <div className="svg-motion-switch-row">
        <span>圆角</span>
        <Switch
          checked={!value.borderless}
          onChange={(checked) =>
            onChange((s) => ({ ...s, borderless: !checked }))
          }
          label="圆角"
        />
      </div>
    </>
  );
}

interface FlipFormProps {
  value: FlipFormState;
  onChange: Dispatch<SetStateAction<FlipFormState>>;
}

export function FlipMotionForm({ value, onChange }: FlipFormProps) {
  return (
    <>
      <div className="svg-motion-field">
        <span>翻开方式</span>
        <div className="svg-motion-seg">
          <button
            type="button"
            className={value.motion === "lift" ? "active" : ""}
            onClick={() => onChange((s) => ({ ...s, motion: "lift" }))}
          >
            上浮
          </button>
          <button
            type="button"
            className={value.motion === "slide" ? "active" : ""}
            onClick={() => onChange((s) => ({ ...s, motion: "slide" }))}
          >
            左滑
          </button>
          <button
            type="button"
            className={value.motion === "fade" ? "active" : ""}
            onClick={() => onChange((s) => ({ ...s, motion: "fade" }))}
          >
            淡出
          </button>
        </div>
      </div>

      <div className="svg-motion-list">
        {value.cards.map((card, idx) => (
          <div key={idx} className="svg-motion-card-item">
            <div className="svg-motion-card-head">
              <span>卡片 {idx + 1}</span>
              {value.cards.length > 1 && (
                <button
                  type="button"
                  className="svg-motion-icon-btn"
                  onClick={() =>
                    onChange((s) => ({
                      ...s,
                      cards: s.cards.filter((_, i) => i !== idx),
                    }))
                  }
                >
                  <Trash2 size={13} />
                </button>
              )}
            </div>
            <input
              value={card.badge ?? ""}
              placeholder={`角标（默认 ${String(idx + 1).padStart(2, "0")}）`}
              onChange={(e) => {
                const nextBadge = e.target.value;
                onChange((s) => ({
                  ...s,
                  cards: s.cards.map((item, i) =>
                    i === idx ? { ...item, badge: nextBadge } : item,
                  ),
                }));
              }}
            />
            <input
              value={card.front}
              placeholder="正面文案"
              onChange={(e) => {
                const nextFront = e.target.value;
                onChange((s) => ({
                  ...s,
                  cards: s.cards.map((item, i) =>
                    i === idx ? { ...item, front: nextFront } : item,
                  ),
                }));
              }}
            />
            <input
              value={card.backTitle}
              placeholder="背面标题（选填）"
              onChange={(e) => {
                const nextBackTitle = e.target.value;
                onChange((s) => ({
                  ...s,
                  cards: s.cards.map((item, i) =>
                    i === idx ? { ...item, backTitle: nextBackTitle } : item,
                  ),
                }));
              }}
            />
            <input
              value={card.backBody}
              placeholder="背面内容"
              onChange={(e) => {
                const nextBackBody = e.target.value;
                onChange((s) => ({
                  ...s,
                  cards: s.cards.map((item, i) =>
                    i === idx ? { ...item, backBody: nextBackBody } : item,
                  ),
                }));
              }}
            />
          </div>
        ))}
        {value.cards.length < 4 && (
          <button
            type="button"
            className="svg-motion-add-btn"
            onClick={() =>
              onChange((s) => ({
                ...s,
                cards: [
                  ...s.cards,
                  {
                    badge: String(s.cards.length + 1).padStart(2, "0"),
                    front: "卡片正面",
                    backTitle: "",
                    backBody: "翻开后显示的内容。",
                  },
                ],
              }))
            }
          >
            <Plus size={14} />
            <span>添加卡片</span>
          </button>
        )}
      </div>
    </>
  );
}

interface QuizFormProps {
  value: QuizFormState;
  onChange: Dispatch<SetStateAction<QuizFormState>>;
}

export function QuizMotionForm({ value, onChange }: QuizFormProps) {
  return (
    <>
      <div className="svg-motion-field">
        <span>反馈节奏</span>
        <div className="svg-motion-seg">
          <button
            type="button"
            className={value.speed === "smooth" ? "active" : ""}
            onClick={() => onChange((s) => ({ ...s, speed: "smooth" }))}
          >
            柔和
          </button>
          <button
            type="button"
            className={value.speed === "snappy" ? "active" : ""}
            onClick={() => onChange((s) => ({ ...s, speed: "snappy" }))}
          >
            干脆
          </button>
        </div>
      </div>

      <div className="svg-motion-switch-row">
        <span>判断对错</span>
        <Switch
          checked={value.graded}
          onChange={(checked) => onChange((s) => ({ ...s, graded: checked }))}
          label="判断对错"
        />
      </div>

      <div className="svg-motion-list">
        <label className="svg-motion-field">
          <span>问题</span>
          <input
            value={value.question}
            onChange={(e) =>
              onChange((s) => ({ ...s, question: e.target.value }))
            }
          />
        </label>
        {value.options.map((opt, idx) => (
          <div key={idx} className="svg-motion-card-item">
            <div className="svg-motion-card-head">
              <span>选项 {idx + 1}</span>
              <div className="svg-motion-switch-inline">
                {value.graded && (
                  <>
                    <span>正确</span>
                    <Switch
                      checked={opt.correct}
                      onChange={(checked) => {
                        onChange((s) => ({
                          ...s,
                          options: s.options.map((item, i) =>
                            i === idx ? { ...item, correct: checked } : item,
                          ),
                        }));
                      }}
                      label={`选项 ${idx + 1} 设为正确`}
                    />
                  </>
                )}
                {value.options.length > 2 && (
                  <button
                    type="button"
                    className="svg-motion-icon-btn"
                    onClick={() =>
                      onChange((s) => ({
                        ...s,
                        options: s.options.filter((_, i) => i !== idx),
                      }))
                    }
                    title="删除"
                  >
                    <Trash2 size={13} />
                  </button>
                )}
              </div>
            </div>
            <input
              value={opt.label}
              placeholder="选项文案"
              onChange={(e) => {
                const nextLabel = e.target.value;
                onChange((s) => ({
                  ...s,
                  options: s.options.map((item, i) =>
                    i === idx ? { ...item, label: nextLabel } : item,
                  ),
                }));
              }}
            />
            <input
              value={opt.feedback}
              placeholder="选中后的反馈（选填）"
              onChange={(e) => {
                const nextFeedback = e.target.value;
                onChange((s) => ({
                  ...s,
                  options: s.options.map((item, i) =>
                    i === idx ? { ...item, feedback: nextFeedback } : item,
                  ),
                }));
              }}
            />
          </div>
        ))}
        {value.options.length < 4 && (
          <button
            type="button"
            className="svg-motion-add-btn"
            onClick={() =>
              onChange((s) => ({
                ...s,
                options: [
                  ...s.options,
                  {
                    label: `选项 ${s.options.length + 1}`,
                    correct: false,
                    feedback: "",
                  },
                ],
              }))
            }
          >
            <Plus size={14} />
            <span>添加选项</span>
          </button>
        )}
      </div>
    </>
  );
}
