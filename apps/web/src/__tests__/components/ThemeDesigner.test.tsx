import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import {
  ThemeDesigner,
  type DesignerVariables,
} from "../../components/Theme/ThemeDesigner";

vi.mock("../../hooks/useUITheme", () => ({
  useUITheme: (selector: (s: { theme: "default" }) => unknown) =>
    selector({ theme: "default" }),
}));

describe("ThemeDesigner", () => {
  it("渲染 4 个整行分区与 3 套预设风格并支持一键切换", () => {
    const onVariablesChange = vi.fn();

    render(
      <ThemeDesigner
        onCSSChange={vi.fn()}
        onVariablesChange={onVariablesChange}
      />,
    );

    expect(screen.getByRole("tab", { name: "外观" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "标题引用" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "组件" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "CSS" })).toBeInTheDocument();

    // 切换为「刊物人文」预设风格
    fireEvent.click(screen.getByText("刊物人文"));
    const afterDirection = onVariablesChange.mock.calls.at(
      -1,
    )?.[0] as DesignerVariables;
    expect(afterDirection.primaryColor).toBe("#B83B2A");
    expect(afterDirection.pageBackground).toBe("");
  });

  it("响应预览区 inspectTarget 切到标题引用并激活对应 H1-H4 级别，且高亮胶囊禁用跟随主题色", () => {
    render(
      <ThemeDesigner
        onCSSChange={vi.fn()}
        inspectTarget={{
          section: "typography",
          blockId: "heading",
          headingLevel: "h3",
          token: 1,
        }}
      />,
    );

    expect(screen.getByRole("tab", { name: "标题引用" })).toHaveClass("active");
    expect(screen.getByRole("tab", { name: "H1" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "H2" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "H3" })).toHaveClass("active");
    expect(screen.getByRole("tab", { name: "H4" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "高亮胶囊" }));
    expect(screen.getByText("胶囊反白文字")).toBeInTheDocument();
    expect(
      screen.getByRole("switch", { name: "H3 跟随主题色" }),
    ).toBeDisabled();
  });

  it("支持展开外观中的正文细节微调，并在组件分区切换子分类与提示块风格", () => {
    const onVariablesChange = vi.fn();
    render(
      <ThemeDesigner
        onCSSChange={vi.fn()}
        onVariablesChange={onVariablesChange}
      />,
    );

    // 默认折叠，点击展开正文细节并步进调整段间距
    expect(screen.queryByLabelText("段落间距")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /正文细节/ }));
    fireEvent.click(screen.getByRole("button", { name: "增加段落间距" }));
    const afterMargin = onVariablesChange.mock.calls.at(
      -1,
    )?.[0] as DesignerVariables;
    expect(afterMargin.paragraphMargin).toBe(18);

    // 切到组件 -> 其他 -> 切换提示块风格
    fireEvent.click(screen.getByRole("tab", { name: "组件" }));
    fireEvent.click(screen.getByRole("tab", { name: "其他" }));
    fireEvent.click(screen.getByRole("button", { name: "跟随主题色" }));

    const latest = onVariablesChange.mock.calls.at(
      -1,
    )?.[0] as DesignerVariables;
    expect(latest.calloutStyle).toBe("primary");
  });

  it("点击预览中的列表元素自动跳到组件→列表子分类，点击行内文字自动展开行内细节", () => {
    const { rerender } = render(
      <ThemeDesigner
        onCSSChange={vi.fn()}
        inspectTarget={{
          section: "components",
          blockId: "list",
          token: 1,
        }}
      />,
    );

    expect(screen.getByRole("tab", { name: "组件" })).toHaveClass("active");
    expect(screen.getByRole("tab", { name: "列表" })).toHaveClass("active");
    expect(screen.getByText("无序列表符号")).toBeInTheDocument();

    rerender(
      <ThemeDesigner
        onCSSChange={vi.fn()}
        inspectTarget={{
          section: "appearance",
          blockId: "inline",
          token: 2,
        }}
      />,
    );
    expect(screen.getByRole("tab", { name: "外观" })).toHaveClass("active");
    expect(screen.getByText("加粗样式")).toBeInTheDocument();
  });

  it("NumberStepper 支持 Escape 放弃输入不提交，以及方向键改值后失焦不回滚", () => {
    const onVariablesChange = vi.fn();
    render(
      <ThemeDesigner
        onCSSChange={vi.fn()}
        onVariablesChange={onVariablesChange}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /正文细节/ }));
    const marginInput = screen.getByRole("textbox", { name: "段落间距" });

    // 输入脏值后按 Escape，应恢复 16 且不提交 30
    fireEvent.focus(marginInput);
    fireEvent.change(marginInput, { target: { value: "30" } });
    fireEvent.keyDown(marginInput, { key: "Escape" });
    fireEvent.blur(marginInput);
    expect(marginInput).toHaveValue("16");
    expect(
      (onVariablesChange.mock.calls.at(-1)?.[0] as DesignerVariables)
        .paragraphMargin,
    ).toBe(16);

    // 聚焦后按 ArrowUp 步进到 18，失焦后保持 18 不回滚
    fireEvent.focus(marginInput);
    fireEvent.keyDown(marginInput, { key: "ArrowUp" });
    fireEvent.blur(marginInput);
    expect(marginInput).toHaveValue("18");
    expect(
      (onVariablesChange.mock.calls.at(-1)?.[0] as DesignerVariables)
        .paragraphMargin,
    ).toBe(18);
  });

  it("支持在正文细节中切换正文字重（300/400/500）并展示跨端兼容提示", () => {
    const onCSSChange = vi.fn();
    const onVariablesChange = vi.fn();
    render(
      <ThemeDesigner
        onCSSChange={onCSSChange}
        onVariablesChange={onVariablesChange}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /正文细节/ }));

    const lightBtn = screen.getByRole("button", { name: "偏细（300）" });
    const regularBtn = screen.getByRole("button", { name: "常规（400）" });
    const mediumBtn = screen.getByRole("button", { name: "偏粗（500）" });

    expect(regularBtn).toHaveAttribute("aria-pressed", "true");
    expect(
      screen.getByText(/iOS 苹方效果明显.*可能回退为常规字重/),
    ).toBeInTheDocument();

    fireEvent.click(lightBtn);
    expect(lightBtn).toHaveAttribute("aria-pressed", "true");
    expect(
      (onVariablesChange.mock.calls.at(-1)?.[0] as DesignerVariables)
        .fontWeight,
    ).toBe("300");
    expect(onCSSChange.mock.calls.at(-1)?.[0]).toContain(
      "--wemd-font-weight: 300;",
    );

    fireEvent.click(mediumBtn);
    expect(mediumBtn).toHaveAttribute("aria-pressed", "true");
    expect(
      (onVariablesChange.mock.calls.at(-1)?.[0] as DesignerVariables)
        .fontWeight,
    ).toBe("500");
    expect(onCSSChange.mock.calls.at(-1)?.[0]).toContain(
      "--wemd-font-weight: 500;",
    );
  });
});
