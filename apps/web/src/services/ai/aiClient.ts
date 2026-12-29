// OpenAI 兼容 chat completions 流式客户端
// Web 端浏览器直连；桌面端优先经 Tauri 受控代理转发以绕过 CORS 限制

import {
  buildProviderExtras,
  type AiConfig,
  resolveChatCompletionsUrl,
} from "./aiConfig";
import {
  appendV1Path,
  hasInvalidHeaderValue,
  isBareOriginUrl,
  resolveModelsUrl,
  sanitizeApiKey,
  validateBaseUrl,
} from "./aiEndpoints";
import {
  FETCH_MODELS_TIMEOUT_MS,
  fetchModels,
  isChatModel,
  type FetchModelsOptions,
} from "./aiModels";
import {
  AiRequestError,
  describeHttpFailure,
  describeNetworkFailure,
  getResponseContentType,
  isAbortError,
  isHtmlContent,
  resolveAiFetch,
  type AiErrorKind,
} from "./aiTransport";

export {
  AiRequestError,
  FETCH_MODELS_TIMEOUT_MS,
  fetchModels,
  isChatModel,
  resolveModelsUrl,
  type AiErrorKind,
  type FetchModelsOptions,
};

export interface AiMessage {
  role: "system" | "user";
  content: string;
}

export interface StreamChatOptions {
  config: AiConfig;
  messages: AiMessage[];
  signal?: AbortSignal;
  temperature?: number;
  onDelta?: (delta: string) => void;
  /** 推理模型的思考增量，仅用于展示进度，不计入结果 */
  onReasoning?: (delta: string) => void;
  /** 是否保留模型思考能力（默认 false，走快速非思考模式） */
  allowThinking?: boolean;
  /** 当无路径根域名自动回退到 /v1 成功时通知调用方同步修正 Base URL */
  onResolvedBaseUrl?: (baseUrl: string) => void;
  fetchImpl?: typeof fetch;
}

const DEFAULT_TEMPERATURE = 0.3;

// 首个分片迟迟不来通常不是"慢"，而是连接挂住或服务商没按流式返回
const STREAM_STALL_MS = 45000;

function describeStall(): AiRequestError {
  return new AiRequestError(
    "timeout",
    `模型服务超过 ${Math.round(STREAM_STALL_MS / 1000)} 秒没有返回内容。可能是该服务商未真正流式返回，或所选模型响应过慢，可在设置中换一个更快的模型再试`,
  );
}

interface StreamDelta {
  content?: string;
  reasoning?: string;
}

function parseStreamLine(line: string): StreamDelta | null {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith(":")) return null;
  if (!trimmed.startsWith("data:")) return null;

  const payload = trimmed.slice(5).trim();
  if (!payload || payload === "[DONE]") return null;

  try {
    const parsed = JSON.parse(payload) as {
      choices?: {
        delta?: {
          content?: string;
          reasoning_content?: string;
          reasoning_details?: { text?: string }[];
        };
      }[];
    };
    const delta = parsed.choices?.[0]?.delta;
    if (!delta) return null;

    // 推理模型先吐 reasoning_content，正文要等思考结束才来。
    // 不展示就是几十秒白屏，但它不是正文，不能计入结果。
    return {
      content: delta.content ?? undefined,
      reasoning:
        delta.reasoning_content ??
        delta.reasoning_details?.map((d) => d.text ?? "").join("") ??
        undefined,
    };
  } catch {
    // 跳过心跳与非标准行，不中断整体流
    return null;
  }
}

export interface TestConnectionOptions {
  config: AiConfig;
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
  onResolvedBaseUrl?: (baseUrl: string) => void;
}

export interface ConnectionProbe {
  /** 首个分片到达耗时，毫秒 */
  firstTokenMs: number;
}

/** 首字超过这个时间，实际使用会明显卡顿 */
export const SLOW_FIRST_TOKEN_MS = 8000;

/**
 * 走真实的流式路径并计首字延迟。
 * 只发一次非流式的 max_tokens=1 只能证明鉴权通过，对排队与吞吐一无所知，
 * 会出现"测试成功但改写一直转圈"。
 */
export async function testConnection(
  options: TestConnectionOptions,
): Promise<ConnectionProbe> {
  const { config, signal, fetchImpl, onResolvedBaseUrl } = options;
  const startedAt = Date.now();

  const messages: AiMessage[] = [{ role: "user", content: "回答一个字：好" }];

  let firstTokenMs = 0;
  await streamChatCompletion({
    config,
    messages,
    signal,
    fetchImpl,
    onResolvedBaseUrl,
    temperature: 0,
    onDelta: () => {
      if (!firstTokenMs) firstTokenMs = Date.now() - startedAt;
    },
  });

  return { firstTokenMs: firstTokenMs || Date.now() - startedAt };
}

function shouldFallbackChatToV1(response: Response): boolean {
  if (response.status === 404 || response.status === 405) return true;
  if (response.ok && isHtmlContent("", getResponseContentType(response))) {
    return true;
  }
  return false;
}

export async function streamChatCompletion(
  options: StreamChatOptions,
): Promise<string> {
  const {
    config,
    messages,
    signal,
    temperature = DEFAULT_TEMPERATURE,
    allowThinking = false,
    onDelta,
    onReasoning,
    onResolvedBaseUrl,
    fetchImpl,
  } = options;

  const baseUrlError = validateBaseUrl(config.baseUrl);
  if (baseUrlError) {
    throw new AiRequestError("bad_request", baseUrlError);
  }

  const apiKey = sanitizeApiKey(config.apiKey);
  if (apiKey && hasInvalidHeaderValue(apiKey)) {
    throw new AiRequestError(
      "auth",
      "API Key 包含非法字符或换行，请重新复制粘贴",
    );
  }

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }

  const extras = allowThinking ? {} : buildProviderExtras(config);
  const hasExtras = Object.keys(extras).length > 0;
  const baseBody = {
    model: config.model.trim(),
    messages,
    temperature,
    stream: true,
  };
  const bodyPayload = JSON.stringify({ ...baseBody, ...extras });

  const transport = resolveAiFetch(fetchImpl);
  const sendRequest = async (
    url: string,
    payload: string = bodyPayload,
  ): Promise<Response> => {
    try {
      return await transport.fetch(url, {
        method: "POST",
        headers,
        body: payload,
        signal,
      });
    } catch (error) {
      if (isAbortError(error)) {
        throw new AiRequestError("aborted", "已取消");
      }
      throw describeNetworkFailure(error, transport.isDesktopProxy);
    }
  };

  let activeUrl = resolveChatCompletionsUrl(config.baseUrl);
  let response = await sendRequest(activeUrl);

  if (shouldFallbackChatToV1(response) && isBareOriginUrl(config.baseUrl)) {
    const v1BaseUrl = appendV1Path(config.baseUrl);
    const v1Url = resolveChatCompletionsUrl(v1BaseUrl);
    const fallbackResponse = await sendRequest(v1Url);
    const useFallback =
      (fallbackResponse.ok &&
        !isHtmlContent("", getResponseContentType(fallbackResponse))) ||
      fallbackResponse.status === 401 ||
      fallbackResponse.status === 403 ||
      fallbackResponse.status === 429;
    if (useFallback) {
      if (fallbackResponse.ok) {
        onResolvedBaseUrl?.(v1BaseUrl);
      }
      void response.body?.cancel?.().catch(() => {});
      activeUrl = v1Url;
      response = fallbackResponse;
    } else {
      void fallbackResponse.body?.cancel?.().catch(() => {});
    }
  }

  // 部分中转或特定模型不认关闭思考参数（返回 400/422），去掉 extras 自动重试一次避免误杀
  if (hasExtras && (response.status === 400 || response.status === 422)) {
    const retryResponse = await sendRequest(
      activeUrl,
      JSON.stringify(baseBody),
    );
    if (retryResponse.ok) {
      void response.body?.cancel?.().catch(() => {});
      response = retryResponse;
    } else {
      void retryResponse.body?.cancel?.().catch(() => {});
    }
  }

  const contentType = getResponseContentType(response);
  if (!response.ok) {
    let body = "";
    try {
      body = typeof response.text === "function" ? await response.text() : "";
    } catch {
      body = "";
    }
    throw describeHttpFailure(response.status, body, contentType);
  }

  if (isHtmlContent("", contentType)) {
    void response.body?.cancel?.().catch(() => {});
    throw new AiRequestError(
      "malformed",
      "接口返回了网页而非流式内容，请检查 Base URL 是否缺少 /v1",
    );
  }

  if (!response.body) {
    throw new AiRequestError("malformed", "模型服务未返回流式内容，请稍后重试");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let result = "";

  let stalled = false;
  const onStall = () => {
    stalled = true;
    void reader.cancel().catch(() => {});
  };
  let stallTimer = setTimeout(onStall, STREAM_STALL_MS);
  const keepAlive = () => {
    clearTimeout(stallTimer);
    stallTimer = setTimeout(onStall, STREAM_STALL_MS);
  };

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      keepAlive();

      buffer += decoder.decode(value, { stream: true });

      // 分块可能在行中间截断，保留末尾不完整的行
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";

      for (const line of lines) {
        const delta = parseStreamLine(line);
        if (!delta) continue;
        if (delta.reasoning) onReasoning?.(delta.reasoning);
        if (delta.content) {
          result += delta.content;
          onDelta?.(delta.content);
        }
      }
    }

    const tail = parseStreamLine(buffer);
    if (tail?.reasoning) onReasoning?.(tail.reasoning);
    if (tail?.content) {
      result += tail.content;
      onDelta?.(tail.content);
    }
  } catch (error) {
    if (stalled) throw describeStall();
    if (isAbortError(error)) {
      throw new AiRequestError("aborted", "已取消");
    }
    throw describeNetworkFailure(error, transport.isDesktopProxy);
  } finally {
    clearTimeout(stallTimer);
    reader.releaseLock?.();
  }

  if (stalled) throw describeStall();

  if (!result.trim()) {
    throw new AiRequestError("malformed", "模型没有返回可用内容，请重试");
  }

  return result;
}
