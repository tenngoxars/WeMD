import CryptoJS from "crypto-js";
import type { ImageUploader } from "../ImageUploader";

export interface AliyunConfig {
  region: string;
  bucket: string;
  accessKeyId: string;
  accessKeySecret: string;
  useSSL?: boolean;
  /** 自定义 CDN 域名，如 https://cdn.example.com */
  cdnHost?: string;
  /** 旧版本设置面板把自定义域名存在这里，读取时兼容 */
  endpoint?: string;
  path?: string;
}

interface NormalizedAliyunConfig {
  accessKeyId: string;
  accessKeySecret: string;
  bucket: string;
  protocol: "https" | "http";
  host: string;
  region: string;
  path: string;
  cdnHost: string;
}

const VALIDATE_TIMEOUT_MS = 15_000;
const UPLOAD_TIMEOUT_MS = 60_000;

function bytesToWordArray(bytes: Uint8Array): CryptoJS.lib.WordArray {
  const words: number[] = [];
  for (let i = 0; i < bytes.length; i++) {
    words[i >>> 2] = (words[i >>> 2] ?? 0) | (bytes[i] << (24 - (i % 4) * 8));
  }
  return CryptoJS.lib.WordArray.create(words, bytes.length);
}

async function blobToUint8Array(blob: Blob): Promise<Uint8Array> {
  if (typeof blob.arrayBuffer === "function") {
    return new Uint8Array(await blob.arrayBuffer());
  }
  return new Promise<Uint8Array>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = () => reject(reader.error ?? new Error("读取文件失败"));
    reader.readAsArrayBuffer(blob);
  });
}

function encodeObjectKey(key: string): string {
  return key
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
}

/**
 * 归一化阿里云 OSS 地域节点，兼容以下常见填法：
 * - oss-cn-hangzhou / cn-hangzhou
 * - oss-cn-hangzhou.aliyuncs.com / https://oss-cn-hangzhou.aliyuncs.com
 * - my-bucket.oss-cn-hangzhou.aliyuncs.com
 */
export function resolveAliyunEndpoint(
  rawRegion: string,
  bucket: string,
  useSSL?: boolean,
): { protocol: "https" | "http"; host: string; region: string } {
  const trimmed = rawRegion.trim();
  const explicitHttp = /^http:\/\//i.test(trimmed);
  const protocol: "https" | "http" =
    useSSL === false || (useSSL === undefined && explicitHttp)
      ? "http"
      : "https";

  let cleaned = trimmed
    .replace(/^https?:\/\//i, "")
    .replace(/\/.*$/, "")
    .replace(/\.+$/, "");

  const bucketPrefix = `${bucket.toLowerCase()}.`;
  if (cleaned.toLowerCase().startsWith(bucketPrefix)) {
    cleaned = cleaned.slice(bucketPrefix.length);
  }

  if (!cleaned || !/^[a-z0-9.-]+$/i.test(cleaned)) {
    throw new Error("地域节点格式无效，例如：oss-cn-hangzhou");
  }

  if (/\.aliyuncs\.com$/i.test(cleaned) || !cleaned.includes(".")) {
    let region = cleaned.replace(/\.aliyuncs\.com$/i, "");
    if (!region) {
      throw new Error("地域节点格式无效，例如：oss-cn-hangzhou");
    }
    if (!/^oss-/i.test(region)) {
      region = `oss-${region}`;
    }
    return {
      protocol,
      region,
      host: `${bucket}.${region}.aliyuncs.com`,
    };
  }

  return {
    protocol,
    region: cleaned,
    host: `${bucket}.${cleaned}`,
  };
}

function normalizeCdnHost(raw?: string): string {
  const trimmed = raw?.trim().replace(/\/+$/, "") ?? "";
  if (!trimmed) return "";
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

function normalizeConfig(config: AliyunConfig): NormalizedAliyunConfig {
  const accessKeyId = config?.accessKeyId?.trim() ?? "";
  const accessKeySecret = config?.accessKeySecret?.trim() ?? "";
  const bucket = config?.bucket?.trim() ?? "";
  const rawRegion = config?.region?.trim() ?? "";

  if (!accessKeyId || !accessKeySecret || !bucket || !rawRegion) {
    throw new Error(
      "请完整填写 AccessKey ID、AccessKey Secret、Bucket 名称和地域节点",
    );
  }

  const { protocol, host, region } = resolveAliyunEndpoint(
    rawRegion,
    bucket,
    config.useSSL,
  );
  const path = config.path?.trim().replace(/^\/+|\/+$/g, "") ?? "";
  // 保持与旧配置的兼容：明确清空 cdnHost 时不回退旧 endpoint
  const rawCdnHost =
    config.cdnHost !== undefined ? config.cdnHost : config.endpoint;

  return {
    accessKeyId,
    accessKeySecret,
    bucket,
    protocol,
    host,
    region,
    path,
    cdnHost: normalizeCdnHost(rawCdnHost),
  };
}

function buildOssAuthHeader(params: {
  method: "PUT" | "DELETE";
  contentMd5: string;
  contentType: string;
  ossDate: string;
  bucket: string;
  objectKey: string;
  accessKeyId: string;
  accessKeySecret: string;
}): string {
  // 浏览器不允许设置标准 Date 头，按 OSS V1 规范同时在 Date 位与 CanonicalizedOSSHeaders 中使用 x-oss-date
  const canonicalResource = `/${params.bucket}/${params.objectKey}`;
  const stringToSign = [
    params.method,
    params.contentMd5,
    params.contentType,
    params.ossDate,
    `x-oss-date:${params.ossDate}\n${canonicalResource}`,
  ].join("\n");

  const signature = CryptoJS.HmacSHA1(
    stringToSign,
    params.accessKeySecret,
  ).toString(CryptoJS.enc.Base64);

  return `OSS ${params.accessKeyId}:${signature}`;
}

function parseOssErrorXml(xml: string): { code?: string; message?: string } {
  const code = xml.match(/<Code>([^<]+)<\/Code>/i)?.[1]?.trim();
  const message = xml.match(/<Message>([^<]+)<\/Message>/i)?.[1]?.trim();
  return { code, message };
}

function formatOssHttpError(status: number, body: string): string {
  const { code, message } = parseOssErrorXml(body);
  switch (code) {
    case "InvalidAccessKeyId":
      return "AccessKey ID 无效，请检查是否填写正确";
    case "SignatureDoesNotMatch":
      return "AccessKey Secret 错误或签名不匹配，请检查密钥与配置";
    case "NoSuchBucket":
      return "Bucket 不存在，请检查 Bucket 名称与地域节点是否对应";
    case "AccessDenied":
      return "权限不足（AccessDenied），请确认 AccessKey 具备该 Bucket 写入权限";
    case "RequestTimeTooSkewed":
      return "本机系统时间偏差过大，请校准系统时间后重试";
    case "InvalidBucketName":
      return "Bucket 名称格式不正确";
    default: {
      const detail = [code, message].filter(Boolean).join("：");
      return detail
        ? `OSS 返回错误（HTTP ${status}，${detail}）`
        : `OSS 返回错误（HTTP ${status}）`;
    }
  }
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (error: unknown) {
    if (
      controller.signal.aborted ||
      (error instanceof DOMException && error.name === "AbortError")
    ) {
      throw new Error("连接 OSS 超时，请检查网络或地域节点");
    }
    throw new Error(
      "无法连接 OSS（常见原因：Bucket 未配置跨域 CORS 或地域节点填写错误）",
    );
  } finally {
    clearTimeout(timer);
  }
}

/**
 * 阿里云 OSS 图床
 * 官网：https://www.aliyun.com/product/oss
 */
export class AliyunUploader implements ImageUploader {
  name = "阿里云 OSS";
  private config: AliyunConfig;

  constructor(config: AliyunConfig) {
    this.config = config;
  }

  configure(config: AliyunConfig) {
    this.config = config;
  }

  private async putObject(
    cfg: NormalizedAliyunConfig,
    objectKey: string,
    payload: Blob,
    timeoutMs: number,
  ): Promise<void> {
    const bytes = await blobToUint8Array(payload);
    const contentMd5 = CryptoJS.MD5(bytesToWordArray(bytes)).toString(
      CryptoJS.enc.Base64,
    );
    const contentType = payload.type || "application/octet-stream";
    const ossDate = new Date().toUTCString();
    const authorization = buildOssAuthHeader({
      method: "PUT",
      contentMd5,
      contentType,
      ossDate,
      bucket: cfg.bucket,
      objectKey,
      accessKeyId: cfg.accessKeyId,
      accessKeySecret: cfg.accessKeySecret,
    });

    const url = `${cfg.protocol}://${cfg.host}/${encodeObjectKey(objectKey)}`;
    const response = await fetchWithTimeout(
      url,
      {
        method: "PUT",
        headers: {
          "Content-MD5": contentMd5,
          "Content-Type": contentType,
          "x-oss-date": ossDate,
          Authorization: authorization,
        },
        body: payload,
      },
      timeoutMs,
    );

    if (!response.ok) {
      const errorBody = await response.text().catch(() => "");
      throw new Error(formatOssHttpError(response.status, errorBody));
    }
  }

  private async deleteObjectSilently(
    cfg: NormalizedAliyunConfig,
    objectKey: string,
  ): Promise<void> {
    const ossDate = new Date().toUTCString();
    const authorization = buildOssAuthHeader({
      method: "DELETE",
      contentMd5: "",
      contentType: "",
      ossDate,
      bucket: cfg.bucket,
      objectKey,
      accessKeyId: cfg.accessKeyId,
      accessKeySecret: cfg.accessKeySecret,
    });

    const url = `${cfg.protocol}://${cfg.host}/${encodeObjectKey(objectKey)}`;
    try {
      await fetchWithTimeout(
        url,
        {
          method: "DELETE",
          headers: {
            "x-oss-date": ossDate,
            Authorization: authorization,
          },
        },
        VALIDATE_TIMEOUT_MS,
      );
    } catch {
      // 清理失败不影响连接验证结果（例如子账号仅有 PutObject 权限或 CORS 未勾选 DELETE）
    }
  }

  async validate(): Promise<boolean> {
    const cfg = normalizeConfig(this.config);
    const filename = `_wemd_test_${Date.now()}.txt`;
    const testKey = cfg.path ? `${cfg.path}/${filename}` : filename;
    const testBlob = new Blob(["test"], { type: "text/plain" });

    await this.putObject(cfg, testKey, testBlob, VALIDATE_TIMEOUT_MS);
    await this.deleteObjectSilently(cfg, testKey);
    return true;
  }

  async upload(file: File): Promise<string> {
    const cfg = normalizeConfig(this.config);
    const dateFilename = `${Date.now()}_${file.name}`;
    const objectKey = cfg.path ? `${cfg.path}/${dateFilename}` : dateFilename;

    try {
      await this.putObject(cfg, objectKey, file, UPLOAD_TIMEOUT_MS);
      const encodedKey = encodeObjectKey(objectKey);
      return cfg.cdnHost
        ? `${cfg.cdnHost}/${encodedKey}`
        : `${cfg.protocol}://${cfg.host}/${encodedKey}`;
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : String(e);
      throw new Error(`上传失败: ${message}`);
    }
  }
}
