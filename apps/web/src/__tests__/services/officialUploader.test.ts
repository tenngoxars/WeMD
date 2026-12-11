import { afterEach, describe, expect, it, vi } from "vitest";
import { ImageHostRequestError } from "../../services/image/ImageUploader";
import { OfficialUploader } from "../../services/image/uploaders/OfficialUploader";

const fakeResponse = (
  status: number,
  body: unknown,
  statusText = "OK",
): Response =>
  ({
    ok: status >= 200 && status < 300,
    status,
    statusText,
    json: async () => body,
  }) as unknown as Response;

describe("OfficialUploader", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("上传成功返回图片地址", async () => {
    const fetchMock = vi.fn(async () =>
      fakeResponse(200, { url: "https://cdn.example.com/a.png" }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const uploader = new OfficialUploader({
      serverUrl: "https://api.example.com",
    });
    await expect(
      uploader.upload(new File(["x"], "a.png", { type: "image/png" })),
    ).resolves.toBe("https://cdn.example.com/a.png");
    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.example.com/upload",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("429 抛出带状态码的 ImageHostRequestError，供上层中止批量上传", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        fakeResponse(429, { error: "最多 10 秒 8 张" }, "Too Many Requests"),
      ),
    );

    const uploader = new OfficialUploader();
    const error = await uploader
      .upload(new File(["x"], "a.png"))
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ImageHostRequestError);
    expect((error as ImageHostRequestError).status).toBe(429);
    expect((error as Error).message).toBe("最多 10 秒 8 张");
  });

  it("错误响应不是 JSON 时回退到状态文案", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          ({
            ok: false,
            status: 429,
            statusText: "Too Many Requests",
            json: async () => {
              throw new SyntaxError("Unexpected token");
            },
          }) as unknown as Response,
      ),
    );

    const uploader = new OfficialUploader();
    const error = await uploader
      .upload(new File(["x"], "a.png"))
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ImageHostRequestError);
    expect((error as ImageHostRequestError).status).toBe(429);
    expect((error as Error).message).toBe("上传失败: Too Many Requests");
  });
});
