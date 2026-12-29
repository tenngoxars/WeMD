// AI 请求错误分类、响应文本提取与运行环境传输选择（桌面端原生转发 vs 浏览器 fetch）

import { getDesktop } from "../../lib/platformAdapter";

export type AiErrorKind =
  | "offline"
  | "network"
  | "auth"
  | "rate_limit"
  | "bad_request"
  | "server"
  | "aborted"
  | "timeout"
  | "malformed";

export class AiRequestError extends Error {
  readonly kind: AiErrorKind;
  readonly status?: number;

  constructor(kind: AiErrorKind, message: string, status?: number) {
    super(message);
    this.name = "AiRequestError";
    this.kind = kind;
    this.status = status;
  }
}

export interface AiTransport {
  fetch: typeof fetch;
  /** 桌面端经 Rust 代理转发，不受浏览器 CORS 限制 */
  isDesktopProxy: boolean;
}

export function resolveAiFetch(fetchImpl?: typeof fetch): AiTransport {
  if (fetchImpl) {
    return {
      fetch: (...args) => fetchImpl(...args),
      isDesktopProxy: false,
    };
  }
  const desktopFetch = getDesktop()?.ai?.fetch;
  if (desktopFetch) {
    return { fetch: desktopFetch, isDesktopProxy: true };
  }
  return {
    // 浏览器原生 fetch 挂在普通对象上以 transport.fetch() 调用会因 this !== window 抛 Illegal invocation
    fetch: (...args) => globalThis.fetch(...args),
    isDesktopProxy: false,
  };
}

export function isAbortError(error: unknown): boolean {
  return (
    error instanceof DOMException &&
    (error.name === "AbortError" || error.code === DOMException.ABORT_ERR)
  );
}

export function isTimeoutError(error: unknown): boolean {
  return (
    (error instanceof DOMException && error.name === "TimeoutError") ||
    (error instanceof Error && error.name === "TimeoutError")
  );
}

export function isHtmlContent(
  body: string,
  contentType?: string | null,
): boolean {
  if (contentType && /text\/html|application\/xhtml\+xml/i.test(contentType)) {
    return true;
  }
  const head = body.trimStart().slice(0, 64);
  return /^<!doctype\s+html\b|^<html\b/i.test(head);
}

export function extractErrorMessage(
  body: string,
  contentType?: string | null,
): string {
  if (!body || isHtmlContent(body, contentType)) return "";
  try {
    const parsed = JSON.parse(body) as {
      error?: { message?: unknown } | string;
      message?: unknown;
      msg?: unknown;
      detail?: unknown;
    };
    const candidates = [
      typeof parsed.error === "string" ? parsed.error : parsed.error?.message,
      parsed.message,
      parsed.msg,
      parsed.detail,
    ];
    for (const item of candidates) {
      if (typeof item === "string" && item.trim()) return item.trim();
    }
    return "";
  } catch {
    return body.trim().slice(0, 120);
  }
}

export function describeHttpFailure(
  status: number,
  body: string,
  contentType?: string | null,
): AiRequestError {
  const detail = extractErrorMessage(body, contentType);
  const suffix = detail ? `（${detail}）` : "";

  if (status === 401 || status === 403) {
    return new AiRequestError(
      "auth",
      `API Key 无效或没有权限，请在「AI 设置」中更新${suffix}`,
      status,
    );
  }
  if (status === 429) {
    return new AiRequestError(
      "rate_limit",
      `请求过于频繁或额度不足，请稍后重试，并确认服务商账户余额${suffix}`,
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
    `请求被拒绝（HTTP ${status}），通常是模型名称不正确，请在「AI 设置」中确认${suffix}`,
    status,
  );
}

export function describeNetworkFailure(
  error?: unknown,
  isDesktopProxy = false,
): AiRequestError {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return new AiRequestError(
      "offline",
      "当前网络不可用，请检查网络连接后重试",
    );
  }
  if (isDesktopProxy) {
    if (isTimeoutError(error)) {
      return new AiRequestError(
        "timeout",
        "连接模型服务超时，请检查网络或中转站状态后重试",
      );
    }
    const detail =
      error instanceof Error && error.message.trim()
        ? `（${error.message.trim().slice(0, 120)}）`
        : "";
    return new AiRequestError(
      "network",
      `无法连接到模型服务，请确认 Base URL 填写正确且服务可访问${detail}`,
    );
  }
  return new AiRequestError(
    "network",
    "无法连接到模型服务。请确认 Base URL 填写正确；若使用自建或中转接口，还需该接口允许浏览器跨域调用（CORS）",
  );
}

export function getResponseContentType(response: Response): string {
  return response.headers?.get?.("content-type") ?? "";
}
