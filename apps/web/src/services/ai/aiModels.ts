// 模型列表拉取（/models）、多格式兼容解析、自定义端点过滤放宽与 /v1 自动回退

import {
  getProviderPreset,
  type AiConfig,
  type AiProviderId,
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
  AiRequestError,
  describeNetworkFailure,
  extractErrorMessage,
  getResponseContentType,
  isAbortError,
  isHtmlContent,
  isTimeoutError,
  resolveAiFetch,
} from "./aiTransport";

export const FETCH_MODELS_TIMEOUT_MS = 15000;

// 确定不可用于文本对话的专用模型关键词（内置与自定义端点共用）
const CORE_NON_CHAT_TOKENS = [
  "embed",
  "embedding",
  "embeddings",
  "bge",
  "gte",
  "m3e",
  "rerank",
  "reranker",
  "whisper",
  "tts",
  "asr",
  "sensevoice",
  "cosyvoice",
  "funasr",
  "paraformer",
  "dall-?e",
  "flux",
  "kolors",
  "stable-?diffusion",
  "sdxl",
  "moderation",
];

// 内置服务商额外过滤的多模态/专用关键词；自定义中转站命名差异大，不再叠加这批词
const STRICT_NON_CHAT_TOKENS = [
  ...CORE_NON_CHAT_TOKENS,
  "audio",
  "speech",
  "voice",
  "image",
  "ocr",
  "video",
  "guard",
  "qwen-mt",
];

const NON_CHAT_PATTERN = new RegExp(
  `(^|[-/_.])(${STRICT_NON_CHAT_TOKENS.join("|")})([-/_.]|$)`,
  "i",
);

const CUSTOM_NON_CHAT_PATTERN = new RegExp(
  `(^|[-/_.])(${CORE_NON_CHAT_TOKENS.join("|")})([-/_.]|$)`,
  "i",
);

function normalizeModelId(id: string): string {
  return id
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .replace(/([A-Za-z])(\d)/g, "$1-$2");
}

interface RawModelItem {
  id?: unknown;
  model?: unknown;
  name?: unknown;
  architecture?: { output_modalities?: unknown };
}

function extractModelId(item: unknown): string {
  if (typeof item === "string") return item.trim();
  if (!item || typeof item !== "object") return "";
  const record = item as RawModelItem;
  for (const candidate of [record.id, record.model, record.name]) {
    if (typeof candidate === "string" && candidate.trim()) {
      return candidate.trim();
    }
  }
  return "";
}

export function isChatModel(item: {
  id?: unknown;
  architecture?: { output_modalities?: unknown };
}): boolean {
  const id = typeof item?.id === "string" ? item.id : "";
  if (!id) return false;

  const modalities = item.architecture?.output_modalities;
  if (Array.isArray(modalities)) {
    return modalities.length === 1 && modalities[0] === "text";
  }

  return !NON_CHAT_PATTERN.test(normalizeModelId(id));
}

function isCustomChatModel(item: unknown, id: string): boolean {
  if (!id) return false;
  if (item && typeof item === "object") {
    const modalities = (item as RawModelItem).architecture?.output_modalities;
    if (Array.isArray(modalities) && modalities.length > 0) {
      return modalities.includes("text");
    }
  }
  return !CUSTOM_NON_CHAT_PATTERN.test(normalizeModelId(id));
}

const CHAT_MODELS_QUERY: Partial<Record<AiProviderId, string>> = {
  siliconflow: "?sub_type=chat",
  moark: "?type=text2text",
  trustedrouter: "?output_modalities=text&view=compact",
};

function describeModelsHttpFailure(
  status: number,
  body: string,
  contentType?: string | null,
): AiRequestError {
  const detail = extractErrorMessage(body, contentType);
  const suffix = detail ? `（${detail}）` : "";

  if (status === 401 || status === 403) {
    return new AiRequestError(
      "auth",
      `API Key 无效或没有权限，请检查 API Key 后重试${suffix}`,
      status,
    );
  }
  if (status === 404 || status === 405) {
    return new AiRequestError(
      "bad_request",
      `该接口不支持自动获取模型列表，或 Base URL 缺少 /v1（HTTP ${status}）${suffix}`,
      status,
    );
  }
  if (status === 429) {
    return new AiRequestError(
      "rate_limit",
      `请求过于频繁或额度不足，请稍后重试${suffix}`,
      status,
    );
  }
  if (status >= 500) {
    return new AiRequestError(
      "server",
      `模型服务暂时不可用（HTTP ${status}），请稍后重试${suffix}`,
      status,
    );
  }
  return new AiRequestError(
    "bad_request",
    `获取模型列表被拒绝（HTTP ${status}）${suffix}`,
    status,
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function findModelArray(payload: unknown): unknown[] | null {
  if (Array.isArray(payload)) return payload;
  if (!isRecord(payload)) return null;
  if (Array.isArray(payload.data)) return payload.data;
  if (Array.isArray(payload.models)) return payload.models;
  if (isRecord(payload.data)) {
    for (const key of ["data", "models", "list"]) {
      if (Array.isArray(payload.data[key])) {
        return payload.data[key] as unknown[];
      }
    }
  }
  return null;
}

function extractPayloadError(payload: unknown): AiRequestError | null {
  if (!isRecord(payload)) return null;
  const errField = payload.error;
  const hasErrorObj =
    typeof errField === "string"
      ? errField.trim().length > 0
      : isRecord(errField);
  const hasBizFailure =
    payload.success === false ||
    (typeof payload.code === "number" &&
      payload.code !== 0 &&
      payload.code !== 200);

  if (!hasErrorObj && !hasBizFailure) return null;

  const message =
    (typeof errField === "string"
      ? errField
      : isRecord(errField) && typeof errField.message === "string"
        ? errField.message
        : "") ||
    (typeof payload.message === "string" ? payload.message : "") ||
    (typeof payload.msg === "string" ? payload.msg : "");
  const code =
    typeof payload.code === "number"
      ? payload.code
      : isRecord(errField) && typeof errField.code === "number"
        ? errField.code
        : undefined;

  const suffix = message.trim() ? `（${message.trim()}）` : "";
  if (code === 401 || code === 403) {
    return new AiRequestError(
      "auth",
      `API Key 无效或没有权限，请检查 API Key 后重试${suffix}`,
      code,
    );
  }
  return new AiRequestError(
    "bad_request",
    `获取模型列表失败${suffix || "，接口返回了错误状态"}`,
    code,
  );
}

function parseModelsPayload(
  payload: unknown,
  provider: AiProviderId,
): string[] {
  const rawItems = findModelArray(payload);
  if (!rawItems) {
    const bizError = extractPayloadError(payload);
    if (bizError) throw bizError;
    throw new AiRequestError("malformed", "模型列表格式无法解析");
  }

  const allIds: string[] = [];
  const filteredIds: string[] = [];

  for (const item of rawItems) {
    const id = extractModelId(item);
    if (!id) continue;
    allIds.push(id);

    const keep =
      provider === "custom"
        ? isCustomChatModel(item, id)
        : isChatModel(
            isRecord(item)
              ? {
                  id,
                  architecture: item.architecture as
                    | { output_modalities?: unknown }
                    | undefined,
                }
              : { id },
          );
    if (keep) filteredIds.push(id);
  }

  // 自定义端点若过滤后全军覆没，回退保留全部模型名，避免误杀
  const selected =
    provider === "custom" && filteredIds.length === 0 && allIds.length > 0
      ? allIds
      : filteredIds;

  return [...new Set(selected)].sort((a, b) => a.localeCompare(b));
}

type ReadModelsJsonResult =
  | { payload: unknown }
  | { nonJson: true; isHtml: boolean }
  | { readError: unknown };

async function readModelsJson(
  response: Response,
): Promise<ReadModelsJsonResult> {
  const contentType = getResponseContentType(response);
  if (isHtmlContent("", contentType)) {
    return { nonJson: true, isHtml: true };
  }

  if (typeof response.text === "function") {
    let rawText = "";
    try {
      rawText = await response.text();
    } catch (error) {
      return { readError: error };
    }
    if (isHtmlContent(rawText, contentType)) {
      return { nonJson: true, isHtml: true };
    }
    try {
      return { payload: JSON.parse(rawText) };
    } catch {
      return { nonJson: true, isHtml: false };
    }
  }

  try {
    return { payload: await response.json() };
  } catch (error) {
    if (isAbortError(error) || isTimeoutError(error)) {
      return { readError: error };
    }
    return { nonJson: true, isHtml: false };
  }
}

export interface FetchModelsOptions {
  config: AiConfig;
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  /** 当无路径根域名自动回退到 /v1 成功时通知调用方同步修正 Base URL */
  onResolvedBaseUrl?: (baseUrl: string) => void;
}

interface SingleAttemptResult {
  ok: true;
  models: string[];
}

interface SingleAttemptFailure {
  ok: false;
  error: AiRequestError;
  retryWithV1: boolean;
}

function classifyFetchError(
  error: unknown,
  signal: AbortSignal,
  isTimedOut: () => boolean,
  isDesktopProxy: boolean,
): SingleAttemptFailure {
  if (isTimedOut() || isTimeoutError(error)) {
    return {
      ok: false,
      error: new AiRequestError(
        "timeout",
        "获取模型列表超时，请检查网络或中转站响应速度",
      ),
      retryWithV1: false,
    };
  }
  if (signal.aborted || isAbortError(error)) {
    return {
      ok: false,
      error: new AiRequestError("aborted", "已取消"),
      retryWithV1: false,
    };
  }
  return {
    ok: false,
    error: describeNetworkFailure(error, isDesktopProxy),
    retryWithV1: false,
  };
}

async function requestModelsOnce(params: {
  url: string;
  headers: Record<string, string>;
  provider: AiProviderId;
  signal: AbortSignal;
  isTimedOut: () => boolean;
  transport: ReturnType<typeof resolveAiFetch>;
}): Promise<SingleAttemptResult | SingleAttemptFailure> {
  const { url, headers, provider, signal, isTimedOut, transport } = params;

  let response: Response;
  try {
    response = await transport.fetch(url, {
      method: "GET",
      headers,
      signal,
    });
  } catch (error) {
    return classifyFetchError(
      error,
      signal,
      isTimedOut,
      transport.isDesktopProxy,
    );
  }

  const contentType = getResponseContentType(response);
  if (!response.ok) {
    let body = "";
    try {
      body = typeof response.text === "function" ? await response.text() : "";
    } catch {
      body = "";
    }
    return {
      ok: false,
      error: describeModelsHttpFailure(response.status, body, contentType),
      retryWithV1: response.status === 404 || response.status === 405,
    };
  }

  const parsed = await readModelsJson(response);
  if ("readError" in parsed) {
    return classifyFetchError(
      parsed.readError,
      signal,
      isTimedOut,
      transport.isDesktopProxy,
    );
  }
  if ("nonJson" in parsed) {
    return {
      ok: false,
      error: new AiRequestError(
        "malformed",
        parsed.isHtml
          ? "接口返回了网页而非模型列表，请检查 Base URL 是否缺少 /v1"
          : "模型列表格式无法解析",
      ),
      retryWithV1: true,
    };
  }

  try {
    const models = parseModelsPayload(parsed.payload, provider);
    return { ok: true, models };
  } catch (error) {
    if (error instanceof AiRequestError) {
      return { ok: false, error, retryWithV1: false };
    }
    return {
      ok: false,
      error: new AiRequestError("malformed", "模型列表格式无法解析"),
      retryWithV1: false,
    };
  }
}

export async function fetchModels(
  options: FetchModelsOptions,
): Promise<string[]> {
  const {
    config,
    signal,
    fetchImpl,
    timeoutMs = FETCH_MODELS_TIMEOUT_MS,
    onResolvedBaseUrl,
  } = options;

  const baseUrlError = validateBaseUrl(config.baseUrl);
  if (baseUrlError) {
    throw new AiRequestError("bad_request", baseUrlError);
  }

  const apiKey = getProviderPreset(config.provider).publicModels
    ? ""
    : sanitizeApiKey(config.apiKey);
  if (apiKey && hasInvalidHeaderValue(apiKey)) {
    throw new AiRequestError(
      "auth",
      "API Key 包含非法字符或换行，请重新复制粘贴",
    );
  }

  const headers: Record<string, string> = { Accept: "application/json" };
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }

  const transport = resolveAiFetch(fetchImpl);
  const query = CHAT_MODELS_QUERY[config.provider] ?? "";

  const controller = new AbortController();
  let timedOut = false;
  const onExternalAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) {
      throw new AiRequestError("aborted", "已取消");
    }
    signal.addEventListener("abort", onExternalAbort, { once: true });
  }
  const timer =
    timeoutMs > 0
      ? setTimeout(() => {
          timedOut = true;
          controller.abort();
        }, timeoutMs)
      : null;

  try {
    const first = await requestModelsOnce({
      url: resolveModelsUrl(config.baseUrl) + query,
      headers,
      provider: config.provider,
      signal: controller.signal,
      isTimedOut: () => timedOut,
      transport,
    });

    if (first.ok) return first.models;

    if (
      first.retryWithV1 &&
      !timedOut &&
      !controller.signal.aborted &&
      isBareOriginUrl(config.baseUrl)
    ) {
      const v1BaseUrl = appendV1Path(config.baseUrl);
      const fallback = await requestModelsOnce({
        url: resolveModelsUrl(v1BaseUrl) + query,
        headers,
        provider: config.provider,
        signal: controller.signal,
        isTimedOut: () => timedOut,
        transport,
      });
      if (fallback.ok) {
        onResolvedBaseUrl?.(v1BaseUrl);
        return fallback.models;
      }
      // /v1 命中了鉴权/限流说明路径正确，优先返回更精准的错误
      if (
        fallback.error.kind === "auth" ||
        fallback.error.kind === "rate_limit"
      ) {
        throw fallback.error;
      }
    }

    throw first.error;
  } finally {
    if (timer !== null) clearTimeout(timer);
    signal?.removeEventListener("abort", onExternalAbort);
  }
}
