import { afterEach, describe, expect, it, vi } from "vitest";

import {
  AiRequestError,
  fetchModels,
  resolveModelsUrl,
  streamChatCompletion,
  type AiMessage,
} from "../../services/ai/aiClient";
import {
  normalizeBaseUrl,
  resolveChatCompletionsUrl,
  validateBaseUrl,
  type AiConfig,
} from "../../services/ai/aiConfig";
import type { DesktopBridge } from "../../types/desktop";

const customConfig: AiConfig = {
  enabled: true,
  provider: "custom",
  baseUrl: "https://relay.example.com/v1",
  apiKey: "sk-custom",
  model: "gpt-4o-mini",
  preference: "",
};

const messages: AiMessage[] = [{ role: "user", content: "你好" }];

function jsonResponse(
  data: unknown,
  status = 200,
  contentType = "application/json",
): Response {
  const body = typeof data === "string" ? data : JSON.stringify(data);
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers({ "content-type": contentType }),
    text: async () => body,
    json: async () => JSON.parse(body),
  } as Response;
}

function sseResponse(
  chunks: string[],
  contentType = "text/event-stream",
): Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  });
  return {
    ok: true,
    status: 200,
    headers: new Headers({ "content-type": contentType }),
    body,
    text: async () => chunks.join(""),
  } as Response;
}

afterEach(() => {
  delete window.wemdDesktop;
  vi.useRealTimers();
});

describe("Base URL 规范化与前置校验", () => {
  it("拒绝空地址、缺协议与格式错误的地址", () => {
    expect(validateBaseUrl("")).toContain("Base URL");
    expect(validateBaseUrl("   ")).toContain("Base URL");
    expect(validateBaseUrl("relay.example.com/v1")).toContain("http://");
    expect(validateBaseUrl("https://")).toContain("格式不正确");
    expect(validateBaseUrl("https://relay.example.com/v1")).toBeNull();
    expect(validateBaseUrl("http://127.0.0.1:11434/v1")).toBeNull();
  });

  it("剥离误贴的 /models、/chat/completions 与尾斜杠", () => {
    expect(normalizeBaseUrl("  https://relay.example.com/v1/models///  ")).toBe(
      "https://relay.example.com/v1",
    );
    expect(
      normalizeBaseUrl("https://relay.example.com/v1/chat/completions/"),
    ).toBe("https://relay.example.com/v1");
    expect(resolveModelsUrl("https://relay.example.com/v1/models")).toBe(
      "https://relay.example.com/v1/models",
    );
    expect(
      resolveChatCompletionsUrl("https://relay.example.com/v1/models/"),
    ).toBe("https://relay.example.com/v1/chat/completions");
  });

  it("fetchModels 在 Base URL 非法时不发请求直接报错", async () => {
    const fetchImpl = vi.fn();
    await expect(
      fetchModels({
        config: { ...customConfig, baseUrl: "relay.example.com/v1" },
        fetchImpl: fetchImpl as unknown as typeof fetch,
      }),
    ).rejects.toMatchObject({ kind: "bad_request" });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("请求前 trim API Key，含换行字符时直接提示重新粘贴", async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({ data: [{ id: "gpt-4o-mini" }] }),
    );
    await fetchModels({
      config: { ...customConfig, apiKey: "  sk-trimmed  " },
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    const [, init] = fetchImpl.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    const headers = init.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer sk-trimmed");
    expect(headers.Accept).toBe("application/json");

    await expect(
      fetchModels({
        config: { ...customConfig, apiKey: "sk-bad\nline" },
        fetchImpl: fetchImpl as unknown as typeof fetch,
      }),
    ).rejects.toMatchObject({ kind: "auth" });
  });
});

describe("无路径根域名自动 /v1 回退", () => {
  it("根域名 /models 返回 404 时自动回退到 /v1/models 并回调修正地址", async () => {
    const onResolvedBaseUrl = vi.fn();
    const fetchImpl = vi.fn(async (url: string) => {
      if (url === "https://relay.example.com/models") {
        return jsonResponse("Not Found", 404, "text/plain");
      }
      return jsonResponse({ data: [{ id: "gpt-4o" }] });
    });

    const models = await fetchModels({
      config: { ...customConfig, baseUrl: "https://relay.example.com" },
      fetchImpl: fetchImpl as unknown as typeof fetch,
      onResolvedBaseUrl,
    });

    expect(models).toEqual(["gpt-4o"]);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(onResolvedBaseUrl).toHaveBeenCalledWith(
      "https://relay.example.com/v1",
    );
  });

  it("根域名 /models 返回 200 HTML（SPA fallback）时自动回退到 /v1/models", async () => {
    const onResolvedBaseUrl = vi.fn();
    const fetchImpl = vi.fn(async (url: string) => {
      if (url === "https://relay.example.com/models") {
        return jsonResponse("<!doctype html><html></html>", 200, "text/html");
      }
      return jsonResponse({ data: [{ id: "claude-3-7-sonnet" }] });
    });

    const models = await fetchModels({
      config: { ...customConfig, baseUrl: "https://relay.example.com/" },
      fetchImpl: fetchImpl as unknown as typeof fetch,
      onResolvedBaseUrl,
    });

    expect(models).toEqual(["claude-3-7-sonnet"]);
    expect(onResolvedBaseUrl).toHaveBeenCalledWith(
      "https://relay.example.com/v1",
    );
  });

  it("已含路径的端点返回 404 时不额外补 /v1，且报错不误指向模型名", async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse("<html><body>404</body></html>", 404, "text/html"),
    );

    let caught: unknown;
    try {
      await fetchModels({
        config: { ...customConfig, baseUrl: "https://relay.example.com/api" },
        fetchImpl: fetchImpl as unknown as typeof fetch,
      });
    } catch (error) {
      caught = error;
    }

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(caught).toBeInstanceOf(AiRequestError);
    const err = caught as AiRequestError;
    expect(err.kind).toBe("bad_request");
    expect(err.message).toContain("/v1");
    expect(err.message).not.toContain("模型名称不正确");
    expect(err.message).not.toContain("<html>");
  });

  it("streamChatCompletion 在根域名 404 时同样自动回退到 /v1/chat/completions", async () => {
    const onResolvedBaseUrl = vi.fn();
    const fetchImpl = vi.fn(async (url: string) => {
      if (url === "https://relay.example.com/chat/completions") {
        return jsonResponse("Not Found", 404, "text/plain");
      }
      return sseResponse([
        `data: ${JSON.stringify({ choices: [{ delta: { content: "好" } }] })}\n`,
        "data: [DONE]\n",
      ]);
    });

    const text = await streamChatCompletion({
      config: { ...customConfig, baseUrl: "https://relay.example.com" },
      messages,
      fetchImpl: fetchImpl as unknown as typeof fetch,
      onResolvedBaseUrl,
    });

    expect(text).toBe("好");
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(onResolvedBaseUrl).toHaveBeenCalledWith(
      "https://relay.example.com/v1",
    );
  });
});

describe("模型列表兼容解析、超时与自定义过滤放宽", () => {
  it("兼容顶层数组、models 字段、data.list 嵌套与纯字符串数组", async () => {
    const samples: unknown[] = [
      [{ id: "m-top" }],
      { models: [{ model: "m-models" }] },
      { data: { list: [{ name: "m-nested" }] } },
      ["m-string"],
    ];

    for (const [sample, expected] of [
      [samples[0], ["m-top"]],
      [samples[1], ["m-models"]],
      [samples[2], ["m-nested"]],
      [samples[3], ["m-string"]],
    ] as [unknown, string[]][]) {
      const fetchImpl = vi.fn(async () => jsonResponse(sample));
      const result = await fetchModels({
        config: customConfig,
        fetchImpl: fetchImpl as unknown as typeof fetch,
      });
      expect(result).toEqual(expected);
    }
  });

  it("非数组 payload.data 抛出 AiRequestError(malformed)，绝不抛裸 TypeError", async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({ data: { unexpected: 1 } }),
    );

    await expect(
      fetchModels({
        config: customConfig,
        fetchImpl: fetchImpl as unknown as typeof fetch,
      }),
    ).rejects.toMatchObject({
      name: "AiRequestError",
      kind: "malformed",
    });
  });

  it("识别 HTTP 200 中的业务 error 并抛出对应错误而非静默空列表", async () => {
    const authFetch = vi.fn(async () =>
      jsonResponse({ code: 401, message: "无效令牌", data: null }),
    );
    await expect(
      fetchModels({
        config: customConfig,
        fetchImpl: authFetch as unknown as typeof fetch,
      }),
    ).rejects.toMatchObject({ kind: "auth" });

    const bizFetch = vi.fn(async () =>
      jsonResponse({ error: { message: "quota exceeded" } }),
    );
    await expect(
      fetchModels({
        config: customConfig,
        fetchImpl: bizFetch as unknown as typeof fetch,
      }),
    ).rejects.toMatchObject({ kind: "bad_request" });
  });

  it("自定义服务商放宽过滤：保留多模态对话模型，且全被过滤时回退保留原列表", async () => {
    const multimodalFetch = vi.fn(async () =>
      jsonResponse({
        data: [
          {
            id: "gemini-2.5-flash-image",
            architecture: { output_modalities: ["text", "image"] },
          },
          { id: "gpt-4o-audio-preview" },
          { id: "text-embedding-3-large" },
        ],
      }),
    );
    const models = await fetchModels({
      config: customConfig,
      fetchImpl: multimodalFetch as unknown as typeof fetch,
    });
    expect(models).toEqual(["gemini-2.5-flash-image", "gpt-4o-audio-preview"]);

    const allFilteredFetch = vi.fn(async () =>
      jsonResponse({ data: [{ id: "custom-whisper-chat" }] }),
    );
    const fallbackModels = await fetchModels({
      config: customConfig,
      fetchImpl: allFilteredFetch as unknown as typeof fetch,
    });
    expect(fallbackModels).toEqual(["custom-whisper-chat"]);
  });

  it("请求超时后中止并抛出 timeout 错误", async () => {
    vi.useFakeTimers();
    const fetchImpl = vi.fn(
      (_url: string, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            reject(new DOMException("Aborted", "AbortError"));
          });
        }),
    );

    const promise = fetchModels({
      config: customConfig,
      timeoutMs: 1000,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    const assertion = expect(promise).rejects.toMatchObject({
      kind: "timeout",
    });

    await vi.advanceTimersByTimeAsync(1100);
    await assertion;
  });

  it("收到响应头后读取响应体期间超时，归类为 timeout 且不触发 /v1 二次请求", async () => {
    vi.useFakeTimers();
    const fetchImpl = vi.fn(
      async (_url: string, init?: RequestInit) =>
        ({
          ok: true,
          status: 200,
          headers: new Headers({ "content-type": "application/json" }),
          text: () =>
            new Promise<string>((_resolve, reject) => {
              init?.signal?.addEventListener("abort", () => {
                reject(new DOMException("Aborted", "AbortError"));
              });
            }),
        }) as Response,
    );

    const promise = fetchModels({
      config: { ...customConfig, baseUrl: "https://relay.example.com" },
      timeoutMs: 1000,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    const assertion = expect(promise).rejects.toMatchObject({
      kind: "timeout",
    });

    await vi.advanceTimersByTimeAsync(1100);
    await assertion;
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("收到响应头后读取响应体期间被用户取消，归类为 aborted 且不触发 /v1 重试", async () => {
    const external = new AbortController();
    const fetchImpl = vi.fn(
      async (_url: string, init?: RequestInit) =>
        ({
          ok: true,
          status: 200,
          headers: new Headers({ "content-type": "application/json" }),
          text: () =>
            new Promise<string>((_resolve, reject) => {
              init?.signal?.addEventListener("abort", () => {
                reject(new DOMException("Aborted", "AbortError"));
              });
              external.abort();
            }),
        }) as Response,
    );

    await expect(
      fetchModels({
        config: { ...customConfig, baseUrl: "https://relay.example.com" },
        signal: external.signal,
        fetchImpl: fetchImpl as unknown as typeof fetch,
      }),
    ).rejects.toMatchObject({ kind: "aborted" });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("streamChatCompletion /v1 回退同样 404 时保留原响应错误详情并取消被丢弃的回退流", async () => {
    const primaryCancel = vi.fn(async () => {});
    const fallbackCancel = vi.fn(async () => {});
    const fetchImpl = vi.fn(async (url: string) => {
      if (url === "https://relay.example.com/chat/completions") {
        return {
          ok: false,
          status: 404,
          headers: new Headers({ "content-type": "application/json" }),
          body: {
            cancel: primaryCancel,
          } as unknown as ReadableStream<Uint8Array>,
          text: async () =>
            JSON.stringify({ error: { message: "origin detail" } }),
        } as Response;
      }
      return {
        ok: false,
        status: 404,
        headers: new Headers({ "content-type": "application/json" }),
        body: {
          cancel: fallbackCancel,
        } as unknown as ReadableStream<Uint8Array>,
        text: async () => JSON.stringify({ error: { message: "v1 detail" } }),
      } as Response;
    });

    let caught: unknown;
    try {
      await streamChatCompletion({
        config: { ...customConfig, baseUrl: "https://relay.example.com" },
        messages,
        fetchImpl: fetchImpl as unknown as typeof fetch,
      });
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(AiRequestError);
    expect((caught as AiRequestError).message).toContain("origin detail");
    expect(primaryCancel).not.toHaveBeenCalled();
    expect(fallbackCancel).toHaveBeenCalledTimes(1);
  });
});

describe("桌面端受控 AI 代理接入", () => {
  it("桌面端自动走 window.wemdDesktop.ai.fetch，失败时不误报 CORS", async () => {
    const desktopFetch = vi.fn(async () =>
      jsonResponse({ data: [{ id: "deepseek-chat" }] }),
    );
    window.wemdDesktop = {
      platform: "darwin",
      fs: {} as DesktopBridge["fs"],
      ai: { fetch: desktopFetch as unknown as typeof fetch },
    };

    const models = await fetchModels({ config: customConfig });
    expect(models).toEqual(["deepseek-chat"]);
    expect(desktopFetch).toHaveBeenCalledTimes(1);

    desktopFetch.mockRejectedValueOnce(new Error("connection refused"));
    let caught: unknown;
    try {
      await fetchModels({ config: customConfig });
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(AiRequestError);
    expect((caught as AiRequestError).message).toContain("connection refused");
    expect((caught as AiRequestError).message).not.toContain("CORS");
  });

  it("浏览器端默认 fetch 不把 transport 对象作为 this 传入，避免原生 Illegal invocation", async () => {
    delete window.wemdDesktop;
    const strictFetch = vi.fn(function (this: unknown) {
      if (this !== undefined && this !== globalThis) {
        throw new TypeError(
          "Failed to execute 'fetch' on 'Window': Illegal invocation",
        );
      }
      return Promise.resolve(
        jsonResponse({ data: [{ id: "DeepSeek-V4-Flash" }] }),
      );
    });
    vi.stubGlobal("fetch", strictFetch);
    try {
      const models = await fetchModels({ config: customConfig });
      expect(models).toEqual(["DeepSeek-V4-Flash"]);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
