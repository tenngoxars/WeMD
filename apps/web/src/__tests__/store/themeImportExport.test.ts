import { beforeEach, describe, expect, it, vi } from "vitest";
import { useThemeStore } from "../../store/themeStore";

vi.mock("react-hot-toast", () => ({
  default: { error: vi.fn(), success: vi.fn() },
}));

const makeFile = (content: string, name: string, type = "text/plain") =>
  ({
    name,
    type,
    text: async () => content,
  }) as unknown as File;

describe("themeStore 导入导出与模式转换", () => {
  beforeEach(() => {
    useThemeStore.setState({
      themeId: "default",
      themeName: "默认主题",
      customCSS: "",
      customThemes: [],
      workspaceBackend: null,
      workspaceId: null,
      workspaceFileBroken: false,
    });
  });

  it("支持导入纯 CSS 主题文件并在重名时自动追加序号", async () => {
    const file1 = makeFile(
      "#wemd p { color: #222; }",
      "极简阅读.css",
      "text/css",
    );
    const ok1 = await useThemeStore.getState().importTheme(file1);
    expect(ok1).toBe(true);

    const file2 = makeFile(
      "#wemd p { color: #333; }",
      "极简阅读.css",
      "text/css",
    );
    const ok2 = await useThemeStore.getState().importTheme(file2);
    expect(ok2).toBe(true);

    const themes = useThemeStore.getState().customThemes;
    expect(themes).toHaveLength(2);
    expect(themes[0].name).toBe("极简阅读");
    expect(themes[0].editorMode).toBe("css");
    expect(themes[1].name).toBe("极简阅读 (1)");

    const attrSelectorCss = makeFile(
      '[data-theme="dark"] #wemd p { color: #eee; }',
      "暗色属性.css",
      "text/css",
    );
    expect(await useThemeStore.getState().importTheme(attrSelectorCss)).toBe(
      true,
    );
  });

  it("拒绝无效的非 CSS 纯文本文件", async () => {
    const badFile = makeFile("hello world no braces", "bad.css", "text/css");
    const ok = await useThemeStore.getState().importTheme(badFile);
    expect(ok).toBe(false);
    expect(useThemeStore.getState().customThemes).toHaveLength(0);
  });

  it("不会将数组 JSON 或损坏的 .json 文件误判为 CSS 主题导入", async () => {
    const arrayJson = makeFile(
      '[{"name": "bad"}]',
      "array.json",
      "application/json",
    );
    expect(await useThemeStore.getState().importTheme(arrayJson)).toBe(false);

    const brokenJson = makeFile(
      'invalid { "name": "broken" }',
      "broken.json",
      "application/json",
    );
    expect(await useThemeStore.getState().importTheme(brokenJson)).toBe(false);

    const arrayVarsJson = makeFile(
      JSON.stringify({ version: 1, name: "坏变量", designerVariables: [] }),
      "bad-vars.json",
      "application/json",
    );
    expect(await useThemeStore.getState().importTheme(arrayVarsJson)).toBe(
      false,
    );

    expect(useThemeStore.getState().customThemes).toHaveLength(0);
  });

  it("支持导入可视化 JSON 主题并自动补全缺省字段", async () => {
    const jsonFile = makeFile(
      JSON.stringify({
        version: 1,
        name: "分享主题",
        editorMode: "visual",
        designerVariables: {
          primaryColor: "#2563EB",
          calloutStyle: "primary",
        },
      }),
      "share.json",
      "application/json",
    );

    const ok = await useThemeStore.getState().importTheme(jsonFile);
    expect(ok).toBe(true);

    const imported = useThemeStore.getState().customThemes[0];
    expect(imported.name).toBe("分享主题");
    expect(imported.editorMode).toBe("visual");
    expect(imported.designerVariables?.primaryColor).toBe("#2563EB");
    expect(imported.designerVariables?.h1.fontSize).toBeGreaterThan(0);
    expect(imported.css).toContain("--wemd-primary-color: #2563EB;");
  });

  it("支持将可视化主题转为纯 CSS 主题并同步当前主题 CSS", () => {
    const created = useThemeStore
      .getState()
      .createTheme("待转换", "visual", "#wemd {}", undefined);
    useThemeStore.getState().selectTheme(created.id);

    useThemeStore.getState().updateTheme(created.id, {
      editorMode: "css",
      css: "#wemd p { color: #111; }",
      designerVariables: undefined,
    });

    const updated = useThemeStore.getState().customThemes[0];
    expect(updated.editorMode).toBe("css");
    expect(updated.designerVariables).toBeUndefined();
    expect(useThemeStore.getState().customCSS).toBe("#wemd p { color: #111; }");
  });
});
