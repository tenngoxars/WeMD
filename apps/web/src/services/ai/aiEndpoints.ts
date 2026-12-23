// AI 接口 URL 规范化、前置校验与无路径根域名 /v1 自动回退辅助

const PROTOCOL_PATTERN = /^https?:\/\//i;
const TRAILING_ENDPOINT_PATTERN = /(\/chat\/completions|\/models)$/i;

/** 校验 Base URL 是否非空且具备合法的 http/https 协议，不合法时返回提示文案 */
export function validateBaseUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return "请先填写 Base URL";
  }
  if (!PROTOCOL_PATTERN.test(trimmed)) {
    return "Base URL 需以 http:// 或 https:// 开头";
  }
  try {
    const parsed = new URL(trimmed);
    if (!parsed.host) {
      return "Base URL 格式不正确，请检查后重试";
    }
  } catch {
    return "Base URL 格式不正确，请检查后重试";
  }
  return null;
}

/** 规范化 Base URL：去空白、去尾斜杠，并剥离误贴的 /chat/completions 或 /models 后缀 */
export function normalizeBaseUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";

  try {
    const parsed = new URL(trimmed);
    let pathname = parsed.pathname.replace(/\/+$/, "");
    while (TRAILING_ENDPOINT_PATTERN.test(pathname)) {
      pathname = pathname
        .replace(TRAILING_ENDPOINT_PATTERN, "")
        .replace(/\/+$/, "");
    }
    parsed.pathname = pathname || "/";
    const serialized = parsed.toString();
    // 根路径且无 query/hash 时去掉 URL.toString() 补上的尾斜杠
    if (pathname === "" && !parsed.search && !parsed.hash) {
      return serialized.replace(/\/+$/, "");
    }
    return pathname ? serialized.replace(/\/+$/, "") : serialized;
  } catch {
    let cleaned = trimmed.replace(/\/+$/, "");
    while (TRAILING_ENDPOINT_PATTERN.test(cleaned)) {
      cleaned = cleaned
        .replace(TRAILING_ENDPOINT_PATTERN, "")
        .replace(/\/+$/, "");
    }
    return cleaned;
  }
}

/** 是否为无路径根域名（如 https://relay.example.com），适合在 404/HTML 时自动尝试补 /v1 */
export function isBareOriginUrl(baseUrl: string): boolean {
  const normalized = normalizeBaseUrl(baseUrl);
  if (!normalized || !PROTOCOL_PATTERN.test(normalized)) return false;
  try {
    const parsed = new URL(normalized);
    return (
      (parsed.pathname === "" || parsed.pathname === "/") &&
      !parsed.search &&
      !parsed.hash
    );
  } catch {
    return false;
  }
}

/** 为无路径根域名补上 /v1 */
export function appendV1Path(baseUrl: string): string {
  const normalized = normalizeBaseUrl(baseUrl);
  try {
    const parsed = new URL(normalized);
    return `${parsed.origin}/v1`;
  } catch {
    return `${normalized.replace(/\/+$/, "")}/v1`;
  }
}

/** 拼装 OpenAI 兼容 /chat/completions 端点（容忍尾斜杠、完整端点、或误贴 /models） */
export function resolveChatCompletionsUrl(baseUrl: string): string {
  const normalized = normalizeBaseUrl(baseUrl);
  if (!normalized) return "/chat/completions";

  try {
    const parsed = new URL(normalized);
    const pathname = parsed.pathname.replace(/\/+$/, "");
    parsed.pathname = `${pathname}/chat/completions`;
    return parsed.toString();
  } catch {
    const trimmed = normalized.replace(/\/+$/, "");
    if (trimmed.endsWith("/chat/completions")) return trimmed;
    return `${trimmed}/chat/completions`;
  }
}

/** 拼装 OpenAI 兼容 /models 端点（容忍尾斜杠、误贴 /chat/completions 或 /models） */
export function resolveModelsUrl(baseUrl: string): string {
  const normalized = normalizeBaseUrl(baseUrl);
  if (!normalized) return "/models";

  try {
    const parsed = new URL(normalized);
    const pathname = parsed.pathname.replace(/\/+$/, "");
    parsed.pathname = `${pathname}/models`;
    return parsed.toString();
  } catch {
    return `${normalized.replace(/\/+$/, "")}/models`;
  }
}

/** 清理并校验 API Key，防止未保存草稿中夹带换行或非 ASCII 控制字符导致 fetch 抛低级 TypeError */
export function sanitizeApiKey(raw: string): string {
  return raw.trim();
}

export function hasInvalidHeaderValue(value: string): boolean {
  // HTTP 请求头仅接受可见 ASCII 与空格/制表符（RFC 7230），禁止换行与非 ISO-8859-1 字符
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code === 0x0d || code === 0x0a || code < 0x20 || code > 0xff) {
      return true;
    }
  }
  return false;
}
