import {
  lazy,
  Suspense,
  useRef,
  useState,
  useEffect,
  useLayoutEffect,
} from "react";
import {
  Heading,
  List,
  Image,
  GalleryHorizontalEnd,
  Loader2,
  Workflow,
  ChevronRight,
  ChevronLeft,
  ListEnd,
  SlidersHorizontal,
  Sparkles,
  WrapText,
} from "lucide-react";
import toast from "react-hot-toast";

import {
  WECHAT_IMAGE_MAX_SIZE_BYTES,
  formatImageSize,
} from "../../services/image/autoCompressImage";
import { uploadEditorImage } from "../../services/image/imageUploadFlow";
import {
  blockTools,
  headingOptions,
  imageLayoutTemplates,
  listOptions,
  mermaidMoreTemplates,
  mermaidPrimaryTemplates,
  svgMotionTemplates,
  textFormatTools,
} from "./toolbarConfigs";
import {
  getPublishingPreference,
  setPublishingPreference,
} from "../../store/publishingPreferences";
import { SyntaxHelpPopover } from "./SyntaxHelpPopover";
import { AiOptimizeButtons } from "./AiOptimize/AiOptimizeButtons";
import { FormatMenu } from "./FormatMenu";
import { ToolbarCompactMenu } from "./ToolbarCompactMenu";
import { SnippetDropdown } from "./Snippets/SnippetDropdown";
import type { Snippet } from "../../services/snippets/snippetTypes";
import "./Toolbar.css";

const SvgMotionModal = lazy(() =>
  import("./SvgMotionModal").then((m) => ({ default: m.SvgMotionModal })),
);

interface ToolbarProps {
  onInsert: (prefix: string, suffix: string, placeholder: string) => void;
  onInsertSnippet?: (snippet: Snippet) => void;
  onSaveSelectionAsSnippet?: () => void;
  onOpenSnippetManager?: (editId?: string) => void;
  onSaveMotionAsSnippet?: (markdownBlock: string, defaultName: string) => void;
  getSelectedText?: () => string;
}

export function Toolbar({
  onInsert,
  onInsertSnippet,
  onSaveSelectionAsSnippet,
  onOpenSnippetManager,
  onSaveMotionAsSnippet,
  getSelectedText,
}: ToolbarProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [showMermaidMenu, setShowMermaidMenu] = useState(false);
  const [showMermaidMore, setShowMermaidMore] = useState(false);
  const [showHeadingMenu, setShowHeadingMenu] = useState(false);
  const [showListMenu, setShowListMenu] = useState(false);
  const [showImageLayoutMenu, setShowImageLayoutMenu] = useState(false);
  const [showMotionMenu, setShowMotionMenu] = useState(false);
  const [showSnippetMenu, setShowSnippetMenu] = useState(false);
  const [showMotionModal, setShowMotionModal] = useState(false);
  const mermaidMenuRef = useRef<HTMLDivElement>(null);
  const headingMenuRef = useRef<HTMLDivElement>(null);
  const listMenuRef = useRef<HTMLDivElement>(null);
  const imageLayoutMenuRef = useRef<HTMLDivElement>(null);
  const motionMenuRef = useRef<HTMLDivElement>(null);
  const mermaidMoreRef = useRef<HTMLDivElement>(null);
  const mermaidSubmenuRef = useRef<HTMLDivElement>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const [compact, setCompact] = useState(false);
  const [mermaidSubmenuSide, setMermaidSubmenuSide] = useState<
    "left" | "right"
  >("right");
  const [linkToFootnote, setLinkToFootnote] = useState(() =>
    getPublishingPreference("linkToFootnote"),
  );
  const [tableWrap, setTableWrap] = useState(() =>
    getPublishingPreference("tableWrap"),
  );

  useLayoutEffect(() => {
    const toolbar = toolbarRef.current;
    if (!toolbar) return;
    const update = () => {
      // jsdom 与尚未完成布局的首帧宽度为 0，保持完整工具栏，避免把操作
      // 静默藏进测试或首帧尚不可测量的菜单里。
      if (!toolbar.clientWidth) return;
      setCompact(toolbar.clientWidth < 680);
    };
    update();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", update);
      return () => window.removeEventListener("resize", update);
    }
    const observer = new ResizeObserver(update);
    observer.observe(toolbar);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    setPublishingPreference("linkToFootnote", linkToFootnote);
  }, [linkToFootnote]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (headingMenuRef.current && !headingMenuRef.current.contains(target)) {
        setShowHeadingMenu(false);
      }
      if (listMenuRef.current && !listMenuRef.current.contains(target)) {
        setShowListMenu(false);
      }
      if (mermaidMenuRef.current && !mermaidMenuRef.current.contains(target)) {
        setShowMermaidMenu(false);
        setShowMermaidMore(false);
      }
      if (
        imageLayoutMenuRef.current &&
        !imageLayoutMenuRef.current.contains(target)
      ) {
        setShowImageLayoutMenu(false);
      }
      if (motionMenuRef.current && !motionMenuRef.current.contains(target)) {
        setShowMotionMenu(false);
      }
    };

    const anyMenuOpen =
      showHeadingMenu ||
      showListMenu ||
      showMermaidMenu ||
      showImageLayoutMenu ||
      showMotionMenu;
    if (anyMenuOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [
    showHeadingMenu,
    showListMenu,
    showMermaidMenu,
    showImageLayoutMenu,
    showMotionMenu,
  ]);

  useEffect(() => {
    if (!showMermaidMore) return;

    const updateSubmenuSide = () => {
      const container = mermaidMoreRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      const spaceRight = window.innerWidth - rect.right;

      const isInRightHalf = rect.left > window.innerWidth / 2;
      const isTightSpace = spaceRight < 300;

      if (isInRightHalf || isTightSpace) {
        setMermaidSubmenuSide("left");
      } else {
        setMermaidSubmenuSide("right");
      }
    };

    const rafId = requestAnimationFrame(updateSubmenuSide);
    window.addEventListener("resize", updateSubmenuSide);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", updateSubmenuSide);
    };
  }, [showMermaidMore]);

  const handleMermaidInsert = (code: string) => {
    onInsert("```mermaid\n", "\n```", code);
    setShowMermaidMenu(false);
    setShowMermaidMore(false);
  };

  const toggleMermaidMenu = () => {
    setShowMermaidMenu((prev) => {
      const next = !prev;
      if (!next) {
        setShowMermaidMore(false);
      } else {
        setShowHeadingMenu(false);
        setShowListMenu(false);
        setShowImageLayoutMenu(false);
        setShowMotionMenu(false);
        setShowSnippetMenu(false);
      }
      return next;
    });
  };

  const handleImageClick = () => {
    fileInputRef.current?.click();
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      toast.error("请选择图片文件");
      return;
    }

    setUploading(true);
    const needAutoCompress = file.size > WECHAT_IMAGE_MAX_SIZE_BYTES;
    const loadingMessage = needAutoCompress
      ? "正在压缩并上传图片..."
      : "正在上传图片...";
    const loadingToastId = toast.loading(loadingMessage);

    try {
      const result = await uploadEditorImage(file, {
        compressionOptions: { maxSizeBytes: WECHAT_IMAGE_MAX_SIZE_BYTES },
      });

      onInsert("![", `](${result.url})`, file.name.replace(/\.[^/.]+$/, ""));

      const successMessage = result.compressed
        ? `图片上传成功（已自动压缩 ${formatImageSize(
            result.originalSize,
          )} -> ${formatImageSize(result.finalSize)}）`
        : "图片上传成功";
      toast.success(successMessage);
    } catch (error) {
      console.error("图片上传失败:", error);
      toast.error(error instanceof Error ? error.message : "图片上传失败");
    } finally {
      toast.dismiss(loadingToastId);
      setUploading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  };

  const toggleLinkToFootnote = () => {
    const next = !linkToFootnote;
    setLinkToFootnote(next);
    toast.success(next ? "已开启：外链转脚注" : "已关闭：外链转脚注", {
      duration: 2000,
    });
  };

  const toggleTableWrap = () => {
    const next = !tableWrap;
    setTableWrap(next);
    setPublishingPreference("tableWrap", next);
    toast.success(next ? "已开启：表格自动换行" : "已关闭：表格自动换行", {
      duration: 2000,
    });
  };

  return (
    <div
      ref={toolbarRef}
      className={`md-toolbar${compact ? " is-compact" : ""}`}
    >
      <div className="toolbar-full-only">
        {textFormatTools.map((tool, index) => (
          <button
            key={index}
            className="md-toolbar-btn"
            onClick={() => onInsert(tool.prefix, tool.suffix, tool.placeholder)}
            data-tooltip={tool.label}
          >
            <tool.icon size={16} />
          </button>
        ))}

        <div className="md-toolbar-dropdown-container" ref={headingMenuRef}>
          <button
            className={`md-toolbar-btn ${showHeadingMenu ? "active" : ""}`}
            onClick={() => {
              setShowHeadingMenu((prev) => !prev);
              setShowListMenu(false);
              setShowMermaidMenu(false);
              setShowImageLayoutMenu(false);
              setShowMotionMenu(false);
              setShowSnippetMenu(false);
            }}
            data-tooltip="标题"
          >
            <Heading size={16} />
          </button>
          {showHeadingMenu && (
            <div className="md-toolbar-dropdown-menu">
              {headingOptions.map((option, idx) => (
                <button
                  key={idx}
                  className="md-toolbar-dropdown-item"
                  onClick={() => {
                    onInsert(option.prefix, option.suffix, option.placeholder);
                    setShowHeadingMenu(false);
                  }}
                >
                  <option.icon size={14} className="mr-2" />
                  <span>{option.label}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="md-toolbar-dropdown-container" ref={listMenuRef}>
          <button
            className={`md-toolbar-btn ${showListMenu ? "active" : ""}`}
            onClick={() => {
              setShowListMenu((prev) => !prev);
              setShowHeadingMenu(false);
              setShowMermaidMenu(false);
              setShowImageLayoutMenu(false);
              setShowMotionMenu(false);
              setShowSnippetMenu(false);
            }}
            data-tooltip="列表"
          >
            <List size={16} />
          </button>
          {showListMenu && (
            <div className="md-toolbar-dropdown-menu">
              {listOptions.map((option, idx) => (
                <button
                  key={idx}
                  className="md-toolbar-dropdown-item"
                  onClick={() => {
                    onInsert(option.prefix, option.suffix, option.placeholder);
                    setShowListMenu(false);
                  }}
                >
                  <option.icon size={14} className="mr-2" />
                  <span>{option.label}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {blockTools.map((tool, index) => (
          <button
            key={index}
            className="md-toolbar-btn"
            onClick={() => onInsert(tool.prefix, tool.suffix, tool.placeholder)}
            data-tooltip={tool.label}
          >
            <tool.icon size={16} />
          </button>
        ))}

        <div className="md-toolbar-dropdown-container" ref={mermaidMenuRef}>
          <button
            className={`md-toolbar-btn ${showMermaidMenu ? "active" : ""}`}
            onClick={toggleMermaidMenu}
            data-tooltip="插入图表"
          >
            <Workflow size={16} />
          </button>

          {showMermaidMenu && (
            <div className="md-toolbar-dropdown-menu">
              {mermaidPrimaryTemplates.map((template, idx) => (
                <button
                  key={idx}
                  className="md-toolbar-dropdown-item"
                  onClick={() => handleMermaidInsert(template.code)}
                >
                  <template.icon size={14} className="mr-2" />
                  <span>{template.label}</span>
                </button>
              ))}
              <div className="md-toolbar-dropdown-more" ref={mermaidMoreRef}>
                <button
                  type="button"
                  className={`md-toolbar-dropdown-item md-toolbar-dropdown-more-btn ${
                    showMermaidMore ? "active" : ""
                  }`}
                  onClick={() => setShowMermaidMore((prev) => !prev)}
                  aria-expanded={showMermaidMore}
                >
                  <span>查看更多</span>
                  {mermaidSubmenuSide === "left" ? (
                    <ChevronLeft
                      size={12}
                      className="md-toolbar-dropdown-chevron"
                    />
                  ) : (
                    <ChevronRight
                      size={12}
                      className="md-toolbar-dropdown-chevron"
                    />
                  )}
                </button>
                {showMermaidMore && (
                  <div
                    ref={mermaidSubmenuRef}
                    className={`md-toolbar-dropdown-submenu ${
                      mermaidSubmenuSide === "left" ? "is-left" : ""
                    }`}
                  >
                    {mermaidMoreTemplates.map((template, idx) => (
                      <button
                        key={idx}
                        className="md-toolbar-dropdown-item"
                        onClick={() => handleMermaidInsert(template.code)}
                      >
                        <template.icon size={14} className="mr-2" />
                        <span>{template.label}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        <button
          className="md-toolbar-btn"
          onClick={handleImageClick}
          disabled={uploading}
          data-tooltip="上传图片"
        >
          {uploading ? (
            <Loader2 size={16} className="spinning" />
          ) : (
            <Image size={16} />
          )}
        </button>

        <div className="md-toolbar-dropdown-container" ref={imageLayoutMenuRef}>
          <button
            className={`md-toolbar-btn ${showImageLayoutMenu ? "active" : ""}`}
            onClick={() => {
              setShowImageLayoutMenu((prev) => !prev);
              setShowHeadingMenu(false);
              setShowListMenu(false);
              setShowMermaidMenu(false);
              setShowMermaidMore(false);
              setShowMotionMenu(false);
              setShowSnippetMenu(false);
            }}
            aria-label="图片排版"
            data-tooltip="图片排版"
          >
            <GalleryHorizontalEnd size={16} />
          </button>
          {showImageLayoutMenu && (
            <div className="md-toolbar-dropdown-menu">
              {imageLayoutTemplates.map((template) => (
                <button
                  key={template.label}
                  className="md-toolbar-dropdown-item"
                  onClick={() => {
                    onInsert(
                      template.prefix,
                      template.suffix,
                      template.placeholder,
                    );
                    setShowImageLayoutMenu(false);
                  }}
                >
                  <template.icon size={14} className="mr-2" />
                  <span>{template.label}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="md-toolbar-dropdown-container" ref={motionMenuRef}>
          <button
            className={`md-toolbar-btn ${showMotionMenu ? "active" : ""}`}
            onClick={() => {
              setShowMotionMenu((prev) => !prev);
              setShowHeadingMenu(false);
              setShowListMenu(false);
              setShowMermaidMenu(false);
              setShowMermaidMore(false);
              setShowImageLayoutMenu(false);
              setShowSnippetMenu(false);
            }}
            aria-label="互动动效"
            data-tooltip="互动动效"
          >
            <Sparkles size={16} />
          </button>
          {showMotionMenu && (
            <div className="md-toolbar-dropdown-menu">
              <button
                className="md-toolbar-dropdown-item"
                onClick={() => {
                  setShowMotionMenu(false);
                  setShowMotionModal(true);
                }}
              >
                <SlidersHorizontal size={14} className="mr-2" />
                <span>自定义配置…</span>
              </button>
              {svgMotionTemplates.map((template) => (
                <button
                  key={template.label}
                  className="md-toolbar-dropdown-item"
                  onClick={() => {
                    onInsert(
                      template.prefix,
                      template.suffix,
                      template.placeholder,
                    );
                    setShowMotionMenu(false);
                  }}
                >
                  <template.icon size={14} className="mr-2" />
                  <span>{template.label}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {onInsertSnippet &&
          onOpenSnippetManager &&
          onSaveSelectionAsSnippet && (
            <SnippetDropdown
              open={showSnippetMenu}
              onToggle={() => {
                setShowSnippetMenu((prev) => !prev);
                setShowHeadingMenu(false);
                setShowListMenu(false);
                setShowMermaidMenu(false);
                setShowMermaidMore(false);
                setShowImageLayoutMenu(false);
                setShowMotionMenu(false);
              }}
              onClose={() => setShowSnippetMenu(false)}
              onInsertSnippet={onInsertSnippet}
              onSaveSelectionAsSnippet={onSaveSelectionAsSnippet}
              onOpenManager={onOpenSnippetManager}
              getSelectedText={getSelectedText ?? (() => "")}
            />
          )}

        <div className="md-toolbar-divider" />

        <button
          className={`md-toolbar-btn md-toolbar-toggle ${linkToFootnote ? "active" : ""}`}
          onClick={toggleLinkToFootnote}
          aria-label={linkToFootnote ? "外链转脚注：开启" : "外链转脚注：关闭"}
          data-tooltip={
            linkToFootnote ? "外链转脚注：开启" : "外链转脚注：关闭"
          }
        >
          <ListEnd size={16} />
        </button>

        <button
          className={`md-toolbar-btn md-toolbar-toggle ${tableWrap ? "active" : ""}`}
          onClick={toggleTableWrap}
          aria-label={tableWrap ? "表格自动换行：开启" : "表格自动换行：关闭"}
          data-tooltip={tableWrap ? "表格自动换行：开启" : "表格自动换行：关闭"}
        >
          <WrapText size={16} />
        </button>

        <FormatMenu />
        <SyntaxHelpPopover />

        <div className="md-toolbar-divider" />

        <AiOptimizeButtons />
      </div>

      {compact && (
        <ToolbarCompactMenu
          onInsert={onInsert}
          uploading={uploading}
          onUpload={handleImageClick}
          onMermaidInsert={handleMermaidInsert}
          onOpenMotionModal={() => setShowMotionModal(true)}
          onOpenSnippetManager={
            onOpenSnippetManager ? () => onOpenSnippetManager() : undefined
          }
          linkToFootnote={linkToFootnote}
          tableWrap={tableWrap}
          onToggleLinkToFootnote={toggleLinkToFootnote}
          onToggleTableWrap={toggleTableWrap}
        />
      )}

      {showMotionModal && (
        <Suspense fallback={null}>
          <SvgMotionModal
            open={showMotionModal}
            onClose={() => setShowMotionModal(false)}
            onInsertMarkdown={(mdBlock) => onInsert(mdBlock, "", "")}
            onSaveAsSnippet={
              onSaveMotionAsSnippet
                ? (mdBlock, defaultName) => {
                    setShowMotionModal(false);
                    onSaveMotionAsSnippet(mdBlock, defaultName);
                  }
                : undefined
            }
          />
        </Suspense>
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleFileChange}
        style={{ display: "none" }}
      />
    </div>
  );
}
