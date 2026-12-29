import { useMemo, useRef, useState } from "react";
import { RotateCcw } from "lucide-react";
import toast from "react-hot-toast";
import { renderSvgMotionHtml } from "@wemd/core";
import { Modal } from "../common/Modal";
import { useThemeStore } from "../../store/themeStore";
import { resolveThemeAccentColor } from "../../utils/themeAccentColor";
import { uploadEditorImage } from "../../services/image/imageUploadFlow";
import { WECHAT_IMAGE_MAX_SIZE_BYTES } from "../../services/image/autoCompressImage";
import {
  buildExpandPayload,
  buildFlipPayload,
  buildQuizPayload,
  buildSwitchPayload,
  serializeExpandMarkdown,
  serializeFlipMarkdown,
  serializeQuizMarkdown,
  serializeSwitchMarkdown,
  type ExpandFormState,
  type FlipFormState,
  type QuizFormState,
  type SvgMotionTab,
  type SwitchFormState,
} from "./svgMotionMarkdown";
import {
  ExpandMotionForm,
  FlipMotionForm,
  QuizMotionForm,
  SwitchMotionForm,
} from "./SvgMotionForms";
import "./SvgMotionModal.css";

interface SvgMotionModalProps {
  open: boolean;
  initialTab?: SvgMotionTab;
  onClose: () => void;
  onInsertMarkdown: (markdownBlock: string) => void;
  onSaveAsSnippet?: (markdownBlock: string, defaultName: string) => void;
}

const TABS: ReadonlyArray<readonly [SvgMotionTab, string]> = [
  ["expand", "点击展开"],
  ["switch", "点击切换"],
  ["flip", "点击翻卡"],
  ["quiz", "互动问答"],
];

const DEFAULT_EXPAND: ExpandFormState = {
  mode: "image",
  image1: "https://img.wemd.app/example.jpg",
  image2: "https://wemd.app/og-image.png",
  revealRatio: 0.45,
  speed: "normal",
  showHint: true,
  borderless: false,
  tag: "",
  title: "点击查看完整内容",
  body: "把长参数、参考答案或幕后故事先收起来。\n\n不打断阅读节奏，想看的读者点一下就能平滑拉开。",
};

const DEFAULT_SWITCH: SwitchFormState = {
  transition: "slide",
  cycles: 2,
  indicator: "dots",
  borderless: false,
  frames: [
    { alt: "第一张", src: "https://img.wemd.app/example.jpg" },
    { alt: "第二张", src: "https://wemd.app/og-image.png" },
  ],
};

const DEFAULT_FLIP: FlipFormState = {
  motion: "lift",
  cards: [
    {
      badge: "01",
      front: "卡片正面文案",
      backTitle: "背面标题",
      backBody: "翻开后显示的详细说明，可用于亮点、幕后或彩蛋。",
    },
    {
      badge: "02",
      front: "另一张卡片正面",
      backTitle: "背面标题",
      backBody: "每张卡片相互独立，支持自定义角标与内容。",
    },
  ],
};

const DEFAULT_QUIZ: QuizFormState = {
  speed: "smooth",
  graded: true,
  question: "下面哪种方式最适合做「改版前后对比」？",
  options: [
    {
      label: "纯文字描述变化",
      correct: false,
      feedback: "不够直观，读者很难脑补差异",
    },
    {
      label: "点击切换（左滑或淡入）",
      correct: true,
      feedback: "点一下原地对比，一眼看出差别",
    },
  ],
};

export function SvgMotionModal({
  open,
  initialTab = "expand",
  onClose,
  onInsertMarkdown,
  onSaveAsSnippet,
}: SvgMotionModalProps) {
  const [tab, setTab] = useState<SvgMotionTab>(initialTab);
  const [expand, setExpand] = useState<ExpandFormState>(DEFAULT_EXPAND);
  const [switcher, setSwitcher] = useState<SwitchFormState>(DEFAULT_SWITCH);
  const [flip, setFlip] = useState<FlipFormState>(DEFAULT_FLIP);
  const [quiz, setQuiz] = useState<QuizFormState>(DEFAULT_QUIZ);
  const [previewKey, setPreviewKey] = useState(0);
  const [uploadingSlot, setUploadingSlot] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const uploadTargetRef = useRef<((url: string) => void) | null>(null);
  const uploadSlotRef = useRef<string | null>(null);

  const { themeId, getThemeCSS, customThemes, getAllThemes } = useThemeStore();
  const currentTheme =
    customThemes.find((t) => t.id === themeId) ||
    getAllThemes().find((t) => t.id === themeId);
  const lightThemeCss = getThemeCSS(themeId, false);
  const accentColor = useMemo(
    () =>
      resolveThemeAccentColor(lightThemeCss, currentTheme?.designerVariables),
    [lightThemeCss, currentTheme],
  );

  const previewHtml = useMemo(() => {
    const payload =
      tab === "expand"
        ? buildExpandPayload(expand)
        : tab === "switch"
          ? buildSwitchPayload(switcher)
          : tab === "quiz"
            ? buildQuizPayload(quiz)
            : buildFlipPayload(flip);
    return renderSvgMotionHtml(payload, accentColor);
  }, [tab, expand, switcher, flip, quiz, accentColor]);

  const triggerUpload = (slot: string, onUrl: (url: string) => void) => {
    uploadSlotRef.current = slot;
    uploadTargetRef.current = onUrl;
    fileInputRef.current?.click();
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    const applyUrl = uploadTargetRef.current;
    const slot = uploadSlotRef.current;
    if (!file || !applyUrl) {
      uploadTargetRef.current = null;
      uploadSlotRef.current = null;
      return;
    }
    setUploadingSlot(slot ?? "uploading");
    try {
      const result = await uploadEditorImage(file, {
        compressionOptions: { maxSizeBytes: WECHAT_IMAGE_MAX_SIZE_BYTES },
      });
      applyUrl(result.url);
      setPreviewKey((k) => k + 1);
      toast.success("图片已上传");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "图片上传失败");
    } finally {
      setUploadingSlot(null);
      uploadTargetRef.current = null;
      uploadSlotRef.current = null;
    }
  };

  const buildCurrentMarkdown = () =>
    tab === "expand"
      ? serializeExpandMarkdown(expand)
      : tab === "switch"
        ? serializeSwitchMarkdown(switcher)
        : tab === "quiz"
          ? serializeQuizMarkdown(quiz)
          : serializeFlipMarkdown(flip);

  const handleInsert = () => {
    onInsertMarkdown(buildCurrentMarkdown());
    onClose();
  };

  const activeTabIndex = Math.max(
    0,
    TABS.findIndex(([key]) => key === tab),
  );

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="互动动效"
      description="自动跟随文章主题色，插入后可直接用 Markdown 编辑"
      className="svg-motion-modal"
      bodyClassName="svg-motion-modal-body"
    >
      <div className="svg-motion-grid">
        <div className="svg-motion-left">
          <div className="svg-motion-tabs" role="tablist">
            <span
              className="svg-motion-tab-indicator"
              aria-hidden="true"
              style={{ transform: `translateX(${activeTabIndex * 100}%)` }}
            />
            {TABS.map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={tab === key}
                className={`svg-motion-tab ${tab === key ? "active" : ""}`}
                onClick={() => {
                  setTab(key);
                  setPreviewKey((k) => k + 1);
                }}
              >
                {label}
              </button>
            ))}
          </div>

          <div key={tab} className="svg-motion-form">
            {tab === "expand" && (
              <ExpandMotionForm
                value={expand}
                onChange={setExpand}
                uploading={uploadingSlot !== null}
                onUpload={triggerUpload}
              />
            )}
            {tab === "switch" && (
              <SwitchMotionForm
                value={switcher}
                onChange={setSwitcher}
                uploading={uploadingSlot !== null}
                onUpload={triggerUpload}
              />
            )}
            {tab === "flip" && (
              <FlipMotionForm value={flip} onChange={setFlip} />
            )}
            {tab === "quiz" && (
              <QuizMotionForm value={quiz} onChange={setQuiz} />
            )}
          </div>
        </div>

        <div className="svg-motion-preview-pane">
          <div className="svg-motion-preview-bar">
            <span>点击预览</span>
            <button
              type="button"
              className="svg-motion-reset-btn"
              onClick={() => setPreviewKey((k) => k + 1)}
            >
              <RotateCcw size={12} />
              <span>重置</span>
            </button>
          </div>
          <div
            key={previewKey}
            className="svg-motion-preview-canvas"
            dangerouslySetInnerHTML={{ __html: previewHtml }}
          />
        </div>
      </div>

      <div className="svg-motion-footer">
        <button
          type="button"
          className="svg-motion-btn-ghost"
          onClick={onClose}
        >
          取消
        </button>
        {onSaveAsSnippet && (
          <button
            type="button"
            className="svg-motion-btn-ghost"
            onClick={() => {
              const tabLabel =
                TABS.find(([id]) => id === tab)?.[1] ?? "互动动效";
              onSaveAsSnippet(buildCurrentMarkdown(), tabLabel);
            }}
          >
            存为片段
          </button>
        )}
        <button
          type="button"
          className="svg-motion-btn-primary"
          onClick={handleInsert}
        >
          插入文章
        </button>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleFileChange}
        style={{ display: "none" }}
      />
    </Modal>
  );
}
