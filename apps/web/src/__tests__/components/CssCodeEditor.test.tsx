import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { CssCodeEditor } from "../../components/Theme/CssCodeEditor";

vi.mock("../../hooks/useUITheme", () => ({
  useUITheme: (selector: (s: { theme: "default" }) => unknown) =>
    selector({ theme: "default" }),
}));

describe("CssCodeEditor", () => {
  it("连续多次外部受控 value 切换均准确同步且不触发多余 onChange", () => {
    const onChange = vi.fn();
    const { rerender, container } = render(
      <CssCodeEditor value="#wemd { color: #111; }" onChange={onChange} />,
    );

    const readText = () =>
      container.querySelector(".cm-content")?.textContent ?? "";

    expect(readText()).toContain("#111");

    rerender(
      <CssCodeEditor value="#wemd { color: #222; }" onChange={onChange} />,
    );
    expect(readText()).toContain("#222");

    rerender(
      <CssCodeEditor value="#wemd { color: #333; }" onChange={onChange} />,
    );
    expect(readText()).toContain("#333");
    expect(onChange).not.toHaveBeenCalled();
  });

  it("仅在可编辑且检测到微信不支持语法时显示提醒胶囊", () => {
    const { rerender } = render(
      <CssCodeEditor value="#wemd p { color: #333; }" onChange={vi.fn()} />,
    );
    expect(screen.queryByText(/微信/)).not.toBeInTheDocument();

    rerender(
      <CssCodeEditor
        value="#wemd p { position: absolute; }"
        onChange={vi.fn()}
      />,
    );
    expect(screen.getByText("检测到 1 项微信不支持的样式")).toBeInTheDocument();

    // 只读模式下不显示提醒胶囊与工具栏
    rerender(
      <CssCodeEditor
        value="#wemd p { position: absolute; }"
        onChange={vi.fn()}
        readOnly
      />,
    );
    expect(screen.queryByText(/微信/)).not.toBeInTheDocument();
  });
});
