import { describe, expect, it, vi } from "vitest";
import {
  applyLocalImageReplacements,
  base64ToFile,
  collectLocalImageRefs,
  isRateLimitError,
  uploadLocalImagesInMarkdown,
  type UploadLocalImagesDeps,
} from "../../services/image/localImageUploadService";
import { ImageHostRequestError } from "../../services/image/ImageUploader";

const BASE_DIR = "/ws/post";

// 构造可用的 readImage mock：按路径返回 base64 数据
const makeReadImage = (
  overrides: Record<
    string,
    | { success: true; data: string; mime: string }
    | { success: false; error: string }
  > = {},
) =>
  vi.fn(async (absPath: string) => {
    const hit = overrides[absPath];
    if (hit) return hit;
    return {
      success: true as const,
      data: btoa(`bytes:${absPath}`),
      mime: "image/png",
    };
  });

const makeUpload = () =>
  vi.fn(async (file: File) => `https://cdn.example.com/${file.name}`);

describe("collectLocalImageRefs", () => {
  it("收集本地图片并按绝对路径去重", () => {
    const md = [
      "![a](./images/a.png)",
      "![b](https://cdn.com/x.png)",
      "![c](../shared/c.png)",
      "![a2](./images/a.png)",
    ].join("\n");
    const refs = collectLocalImageRefs(md, BASE_DIR);
    expect(refs.map((r) => r.absPath)).toEqual([
      "/ws/post/images/a.png",
      "/ws/shared/c.png",
    ]);
  });

  it("支持 title 与尖括号形式", () => {
    const md = '![a](a.png "标题")\n![b](<b.png>)';
    const refs = collectLocalImageRefs(md, BASE_DIR);
    expect(refs.map((r) => r.src)).toEqual(["a.png", "b.png"]);
  });

  it("同一文件的不同 src 写法合并到同一条记录", () => {
    const md = "![a](./a.png)\n![a2](a.png)";
    const refs = collectLocalImageRefs(md, BASE_DIR);
    expect(refs).toHaveLength(1);
    expect(refs[0].srcs).toEqual(["./a.png", "a.png"]);
  });

  it("跳过反引号与波浪线围栏代码块（含缩进、info string、引用块与列表内）", () => {
    const md = [
      "```markdown",
      "![示例1](./a.png)",
      "```",
      "",
      "~~~",
      "![示例2](./b.png)",
      "~~~",
      "",
      "   ```",
      "   ![示例3](./c.png)",
      "   ```",
      "",
      "> ```md",
      "> ![示例4](./d.png)",
      "> ```",
      "",
      "- 列表项",
      "  ```",
      "  ![示例5](./e.png)",
      "  ```",
      "",
      "````markdown",
      "```",
      "![示例6](./f.png)",
      "```",
      "````",
    ].join("\n");

    expect(collectLocalImageRefs(md, BASE_DIR)).toEqual([]);
  });

  it("跳过单反引号与多反引号行内代码", () => {
    const md = [
      "行内示例 `![x](./a.png)` 不会上传。",
      "多反引号示例 `` `![y](./b.png)` `` 也不会上传。",
      "伪造开头的行内代码 `![fake](`![real](./c.png) 只识别真实图片。",
      "行内代码做括号内容 ![alt](`not an image`) 不应误判。",
    ].join("\n");

    const refs = collectLocalImageRefs(md, BASE_DIR);
    expect(refs.map((r) => r.src)).toEqual(["./c.png"]);
  });

  it("支持 WeMD imageFlow 多图语法与带行内代码的 alt 文本", () => {
    const md = [
      "<![图1](./a.png), ![图2](./b.png)>",
      "![含 `code` 的描述](./c.png)",
    ].join("\n");

    const refs = collectLocalImageRefs(md, BASE_DIR);
    expect(refs.map((r) => r.src)).toEqual(["./a.png", "./b.png", "./c.png"]);
  });

  it("跳过反斜杠转义的 \\![alt](src)，但保留双反斜杠后的真实图片", () => {
    const md = "\\![escaped](./a.png)\n\\\\![real](./b.png)";
    const refs = collectLocalImageRefs(md, BASE_DIR);
    expect(refs.map((r) => r.src)).toEqual(["./b.png"]);
  });

  it("markdown-it 转义的 %20 与中文路径解析为同一个绝对路径", () => {
    const md = [
      "![a](./my%20images/%E4%B8%AD%E6%96%87.png)",
      "![b](<./my images/中文.png>)",
    ].join("\n");
    const refs = collectLocalImageRefs(md, BASE_DIR);
    expect(refs).toHaveLength(1);
    expect(refs[0].absPath).toBe("/ws/post/my images/中文.png");
  });
});

describe("uploadLocalImagesInMarkdown", () => {
  it("正常替换多张本地图片", async () => {
    const md = "![a](a.png)\n![b](b.png)";
    const readImage = makeReadImage();
    const upload = makeUpload();
    const deps: UploadLocalImagesDeps = { readImage, upload };

    const result = await uploadLocalImagesInMarkdown(md, BASE_DIR, deps);
    expect(result.uploaded).toBe(2);
    expect(result.failed).toEqual([]);
    expect(result.markdown).toBe(
      "![a](https://cdn.example.com/a.png)\n![b](https://cdn.example.com/b.png)",
    );
  });

  it("同一图片多处引用只上传一次，但全部替换", async () => {
    const md = "![a](a.png)\n文字\n![a2](a.png)";
    const readImage = makeReadImage();
    const upload = makeUpload();

    const result = await uploadLocalImagesInMarkdown(md, BASE_DIR, {
      readImage,
      upload,
    });
    expect(upload).toHaveBeenCalledTimes(1);
    expect(readImage).toHaveBeenCalledTimes(1);
    expect(result.uploaded).toBe(1);
    expect(result.markdown).toBe(
      "![a](https://cdn.example.com/a.png)\n文字\n![a2](https://cdn.example.com/a.png)",
    );
  });

  it("同一图片的不同 src 写法也会被替换", async () => {
    const md = "![a](./a.png)\n![a2](a.png)";
    const result = await uploadLocalImagesInMarkdown(md, BASE_DIR, {
      readImage: makeReadImage(),
      upload: makeUpload(),
    });
    expect(result.uploaded).toBe(1);
    expect(result.markdown).toBe(
      "![a](https://cdn.example.com/a.png)\n![a2](https://cdn.example.com/a.png)",
    );
  });

  it("代码块与行内代码中的图片示例完全不触发上传且原样保留", async () => {
    const md = [
      "请使用 `![示例](./a.png)` 或：",
      "",
      "```markdown",
      "![示例](./a.png)",
      "```",
    ].join("\n");
    const readImage = makeReadImage();
    const upload = makeUpload();

    const result = await uploadLocalImagesInMarkdown(md, BASE_DIR, {
      readImage,
      upload,
    });
    expect(result.uploaded).toBe(0);
    expect(result.markdown).toBe(md);
    expect(readImage).not.toHaveBeenCalled();
    expect(upload).not.toHaveBeenCalled();
  });

  it("同一路径同时出现在代码块、行内代码与正文中时，仅替换正文里的真实图片", async () => {
    const md = [
      "前缀 emoji 🚀 与行内代码 `![示例 🚀](./a.png)` 保持不变",
      "",
      "```markdown",
      "![代码块示例](./a.png)",
      "```",
      "",
      "~~~",
      "![波浪线代码块](./a.png)",
      "~~~",
      "",
      '正文真实图片：![含 `code` 的真实图](./a.png "标题")',
    ].join("\n");
    const readImage = makeReadImage();
    const upload = makeUpload();

    const result = await uploadLocalImagesInMarkdown(md, BASE_DIR, {
      readImage,
      upload,
    });
    expect(result.uploaded).toBe(1);
    expect(upload).toHaveBeenCalledTimes(1);
    expect(result.markdown).toBe(
      [
        "前缀 emoji 🚀 与行内代码 `![示例 🚀](./a.png)` 保持不变",
        "",
        "```markdown",
        "![代码块示例](./a.png)",
        "```",
        "",
        "~~~",
        "![波浪线代码块](./a.png)",
        "~~~",
        "",
        '正文真实图片：![含 `code` 的真实图](https://cdn.example.com/a.png "标题")',
      ].join("\n"),
    );
  });

  it("支持替换尖括号包裹路径的图片并去掉不再需要的尖括号", async () => {
    const md = "![空格路径](<./my images/a.png>)";
    const result = await uploadLocalImagesInMarkdown(md, BASE_DIR, {
      readImage: makeReadImage(),
      upload: makeUpload(),
    });
    expect(result.uploaded).toBe(1);
    expect(result.markdown).toBe("![空格路径](https://cdn.example.com/a.png)");
  });

  it("http 图片跳过，不触发上传", async () => {
    const md = "![x](https://cdn.com/x.png)";
    const readImage = makeReadImage();
    const upload = makeUpload();

    const result = await uploadLocalImagesInMarkdown(md, BASE_DIR, {
      readImage,
      upload,
    });
    expect(result.uploaded).toBe(0);
    expect(result.markdown).toBe(md);
    expect(readImage).not.toHaveBeenCalled();
    expect(upload).not.toHaveBeenCalled();
  });

  it("单张失败不影响其他图片", async () => {
    const md = "![a](a.png)\n![b](b.png)";
    const readImage = makeReadImage({
      "/ws/post/a.png": { success: false, error: "File not found" },
    });
    const upload = makeUpload();

    const result = await uploadLocalImagesInMarkdown(md, BASE_DIR, {
      readImage,
      upload,
    });
    expect(result.uploaded).toBe(1);
    expect(result.failed).toEqual([{ src: "a.png", reason: "File not found" }]);
    expect(result.markdown).toBe(
      "![a](a.png)\n![b](https://cdn.example.com/b.png)",
    );
  });

  it("替换时保留 alt 与 title", async () => {
    const md = '![描述](a.png "图片标题")';
    const result = await uploadLocalImagesInMarkdown(md, BASE_DIR, {
      readImage: makeReadImage(),
      upload: makeUpload(),
    });
    expect(result.markdown).toBe(
      '![描述](https://cdn.example.com/a.png "图片标题")',
    );
  });

  it("onProgress 先报总数，再逐张汇报进度", async () => {
    const md = "![a](a.png)\n![b](b.png)";
    const progress: Array<[number, number]> = [];
    await uploadLocalImagesInMarkdown(md, BASE_DIR, {
      readImage: makeReadImage(),
      upload: makeUpload(),
      onProgress: (done, total) => progress.push([done, total]),
    });
    expect(progress).toEqual([
      [0, 2],
      [1, 2],
      [2, 2],
    ]);
  });

  it("返回绝对路径到在线地址的替换映射，供调用方重放", async () => {
    const md = "![a](./a.png)\n![b](b.png)";
    const result = await uploadLocalImagesInMarkdown(md, BASE_DIR, {
      readImage: makeReadImage(),
      upload: makeUpload(),
    });
    expect([...result.replacements]).toEqual([
      ["/ws/post/a.png", "https://cdn.example.com/a.png"],
      ["/ws/post/b.png", "https://cdn.example.com/b.png"],
    ]);
    expect(result.rateLimited).toBe(false);
    expect(result.skipped).toBe(0);
  });

  it("官方图床逐张之间按间隔等待，第一张不等待", async () => {
    const md = "![a](a.png)\n![b](b.png)\n![c](c.png)";
    const sleep = vi.fn(async () => undefined);
    const result = await uploadLocalImagesInMarkdown(md, BASE_DIR, {
      readImage: makeReadImage(),
      upload: makeUpload(),
      minIntervalMs: 2500,
      sleep,
    });
    expect(sleep.mock.calls).toEqual([[2500], [2500]]);
    expect(result.uploaded).toBe(3);
  });

  it("自有图床（不限速）不做额外等待", async () => {
    const sleep = vi.fn(async () => undefined);
    await uploadLocalImagesInMarkdown("![a](a.png)\n![b](b.png)", BASE_DIR, {
      readImage: makeReadImage(),
      upload: makeUpload(),
      sleep,
    });
    expect(sleep).not.toHaveBeenCalled();
  });

  it("遇到 429 中止剩余上传，保留已成功图片的替换", async () => {
    const md = "![a](a.png)\n![b](b.png)\n![c](c.png)";
    const upload = vi.fn(async (file: File) => {
      if (file.name === "b.png") {
        throw new ImageHostRequestError("最多 10 秒 8 张", 429);
      }
      return `https://cdn.example.com/${file.name}`;
    });
    const sleep = vi.fn(async () => undefined);

    const result = await uploadLocalImagesInMarkdown(md, BASE_DIR, {
      readImage: makeReadImage(),
      upload,
      minIntervalMs: 2500,
      sleep,
    });

    expect(upload).toHaveBeenCalledTimes(2);
    expect(result.uploaded).toBe(1);
    expect(result.rateLimited).toBe(true);
    expect(result.skipped).toBe(1);
    expect(result.failed).toEqual([
      { src: "b.png", reason: "最多 10 秒 8 张" },
    ]);
    expect(result.markdown).toBe(
      "![a](https://cdn.example.com/a.png)\n![b](b.png)\n![c](c.png)",
    );
  });

  it("isRateLimitError 识别状态码与常见限流文案", () => {
    expect(isRateLimitError(new ImageHostRequestError("x", 429))).toBe(true);
    expect(isRateLimitError(new ImageHostRequestError("x", 500))).toBe(false);
    expect(isRateLimitError(new Error("上传失败: Too Many Requests"))).toBe(
      true,
    );
    expect(isRateLimitError(new Error("请求过于频繁，请稍后再试"))).toBe(true);
    expect(isRateLimitError(new Error("File not found"))).toBe(false);
    expect(isRateLimitError(new Error("图片 id 4290 不存在"))).toBe(false);
  });
});

describe("applyLocalImageReplacements", () => {
  it("把映射重放到后续编辑过的正文，只改图片链接", () => {
    const latest = "新写的一段\n\n![a](./a.png)\n\n又写了一段";
    const replacements = new Map([
      ["/ws/post/a.png", "https://cdn.example.com/a.png"],
    ]);
    expect(applyLocalImageReplacements(latest, BASE_DIR, replacements)).toBe(
      "新写的一段\n\n![a](https://cdn.example.com/a.png)\n\n又写了一段",
    );
  });

  it("仍跳过代码块中未上传的图片，并保留 title", () => {
    const latest = [
      "```md",
      "![a](./a.png)",
      "```",
      "",
      '![a](./a.png "标题")',
      "",
      "![b](./b.png)",
    ].join("\n");
    const replacements = new Map([
      ["/ws/post/a.png", "https://cdn.example.com/a.png"],
    ]);
    expect(applyLocalImageReplacements(latest, BASE_DIR, replacements)).toBe(
      [
        "```md",
        "![a](./a.png)",
        "```",
        "",
        '![a](https://cdn.example.com/a.png "标题")',
        "",
        "![b](./b.png)",
      ].join("\n"),
    );
  });

  it("空映射或没有命中时原样返回", () => {
    const md = "![a](./a.png)";
    expect(applyLocalImageReplacements(md, BASE_DIR, new Map())).toBe(md);
    expect(
      applyLocalImageReplacements(
        md,
        BASE_DIR,
        new Map([["/ws/post/z.png", "https://cdn.example.com/z.png"]]),
      ),
    ).toBe(md);
  });
});

describe("base64ToFile", () => {
  const readAsText = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = () => reject(reader.error);
      reader.readAsText(file);
    });

  const readAsBytes = (file: File): Promise<Uint8Array> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () =>
        resolve(new Uint8Array(reader.result as ArrayBuffer));
      reader.onerror = () => reject(reader.error);
      reader.readAsArrayBuffer(file);
    });

  it("正确还原字节内容", async () => {
    const file = base64ToFile(btoa("hello"), "a.png", "image/png");
    expect(file.name).toBe("a.png");
    expect(file.type).toBe("image/png");
    expect(file.size).toBe(5);
    expect(await readAsText(file)).toBe("hello");
  });

  it("支持二进制字节", async () => {
    const bytes = new Uint8Array([0, 1, 2, 255]);
    const file = base64ToFile(
      btoa(String.fromCharCode(...bytes)),
      "b.bin",
      "application/octet-stream",
    );
    expect(await readAsBytes(file)).toEqual(bytes);
  });
});
