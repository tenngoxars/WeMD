import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import CryptoJS from "crypto-js";

const sdk = vi.hoisted(() => ({
  cosPutObject: vi.fn(),
  qiniuUpload: vi.fn(),
}));

type CosCallback = (err: null, data: { Location: string }) => void;

vi.mock("cos-js-sdk-v5", () => ({
  default: class {
    putObject(params: unknown, callback: CosCallback) {
      sdk.cosPutObject(params, callback);
    }
  },
}));

vi.mock("qiniu-js", () => ({
  upload: sdk.qiniuUpload,
  region: {
    z0: "z0",
    z1: "z1",
    z2: "z2",
    na0: "na0",
    as0: "as0",
    cnEast2: "cn-east-2",
  },
}));

import {
  AliyunUploader,
  resolveAliyunEndpoint,
} from "../../services/image/uploaders/AliyunUploader";
import { TencentUploader } from "../../services/image/uploaders/TencentUploader";
import { QiniuUploader } from "../../services/image/uploaders/QiniuUploader";

const imageFile = () => new File(["x"], "demo.png", { type: "image/png" });

const aliyunBase = {
  region: "oss-cn-hangzhou",
  bucket: "my-bucket",
  accessKeyId: "ak",
  accessKeySecret: "sk",
};

const tencentBase = {
  secretId: "sid",
  secretKey: "skey",
  bucket: "my-bucket-1250000000",
  region: "ap-guangzhou",
};

const qiniuBase = {
  accessKey: "ak",
  secretKey: "sk",
  bucket: "my-bucket",
  domain: "https://cdn.example.com",
};

describe("阿里云 OSS 上传与验证", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset().mockResolvedValue(new Response("", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("填写自定义域名后用域名拼接图片地址并去掉多余尾斜杠", async () => {
    const uploader = new AliyunUploader({
      ...aliyunBase,
      cdnHost: "https://cdn.example.com/",
    });

    await expect(uploader.upload(imageFile())).resolves.toMatch(
      /^https:\/\/cdn\.example\.com\/\d+_demo\.png$/,
    );
  });

  it("兼容旧配置里存在 endpoint 的自定义域名", async () => {
    const uploader = new AliyunUploader({
      ...aliyunBase,
      endpoint: "https://legacy.example.com",
    });

    await expect(uploader.upload(imageFile())).resolves.toMatch(
      /^https:\/\/legacy\.example\.com\/\d+_demo\.png$/,
    );
  });

  it("同时存在新旧字段时以新字段为准", async () => {
    const uploader = new AliyunUploader({
      ...aliyunBase,
      cdnHost: "https://cdn.example.com",
      endpoint: "https://legacy.example.com",
    });

    await expect(uploader.upload(imageFile())).resolves.toMatch(
      /^https:\/\/cdn\.example\.com\//,
    );
  });

  it("不填自定义域名时返回 OSS 默认地址", async () => {
    const uploader = new AliyunUploader({ ...aliyunBase });

    await expect(uploader.upload(imageFile())).resolves.toMatch(
      /^https:\/\/my-bucket\.oss-cn-hangzhou\.aliyuncs\.com\/\d+_demo\.png$/,
    );
  });

  it("自定义域名清空后回到 OSS 默认地址", async () => {
    const uploader = new AliyunUploader({
      ...aliyunBase,
      cdnHost: "",
      endpoint: "https://legacy.example.com",
    });

    await expect(uploader.upload(imageFile())).resolves.toMatch(
      /^https:\/\/my-bucket\.oss-cn-hangzhou\.aliyuncs\.com\//,
    );
  });

  it.each([
    ["oss-cn-hangzhou", "https", "my-bucket.oss-cn-hangzhou.aliyuncs.com"],
    ["  cn-hangzhou  ", "https", "my-bucket.oss-cn-hangzhou.aliyuncs.com"],
    [
      "oss-cn-hangzhou.aliyuncs.com",
      "https",
      "my-bucket.oss-cn-hangzhou.aliyuncs.com",
    ],
    [
      "https://oss-cn-hangzhou.aliyuncs.com/",
      "https",
      "my-bucket.oss-cn-hangzhou.aliyuncs.com",
    ],
    [
      "http://oss-cn-hangzhou.aliyuncs.com",
      "http",
      "my-bucket.oss-cn-hangzhou.aliyuncs.com",
    ],
    [
      "my-bucket.oss-cn-hangzhou.aliyuncs.com",
      "https",
      "my-bucket.oss-cn-hangzhou.aliyuncs.com",
    ],
    [
      "oss-cn-hangzhou-internal.aliyuncs.com",
      "https",
      "my-bucket.oss-cn-hangzhou-internal.aliyuncs.com",
    ],
  ])("兼容地域节点写法：%s", (rawRegion, expectedProtocol, expectedHost) => {
    const resolved = resolveAliyunEndpoint(rawRegion, "my-bucket");
    expect(resolved.protocol).toBe(expectedProtocol);
    expect(resolved.host).toBe(expectedHost);
  });

  it("按 OSS V1 规范签名上传并在测试连接后清理测试文件", async () => {
    const uploader = new AliyunUploader({
      region: " https://oss-cn-hangzhou.aliyuncs.com ",
      bucket: " my-bucket ",
      accessKeyId: " ak ",
      accessKeySecret: " sk ",
    });

    await expect(uploader.validate()).resolves.toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    const [putUrl, putInit] = fetchMock.mock.calls[0] as [string, RequestInit];
    const [delUrl, delInit] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(putUrl).toMatch(
      /^https:\/\/my-bucket\.oss-cn-hangzhou\.aliyuncs\.com\/_wemd_test_\d+\.txt$/,
    );
    expect(putInit.method).toBe("PUT");
    expect(delUrl).toBe(putUrl);
    expect(delInit.method).toBe("DELETE");

    const headers = putInit.headers as Record<string, string>;
    expect(headers["Content-Type"]).toBe("text/plain");
    expect(headers["Content-MD5"]).toBe(
      CryptoJS.MD5("test").toString(CryptoJS.enc.Base64),
    );
    const objectKey = new URL(putUrl).pathname.slice(1);
    const expectedStringToSign = [
      "PUT",
      headers["Content-MD5"],
      "text/plain",
      headers["x-oss-date"],
      `x-oss-date:${headers["x-oss-date"]}\n/my-bucket/${objectKey}`,
    ].join("\n");
    const expectedSig = CryptoJS.HmacSHA1(expectedStringToSign, "sk").toString(
      CryptoJS.enc.Base64,
    );
    expect(headers.Authorization).toBe(`OSS ak:${expectedSig}`);
  });

  it("解析 OSS 错误 XML 与网络/CORS 拦截并抛出可读原因", async () => {
    const uploader = new AliyunUploader({ ...aliyunBase });

    fetchMock.mockResolvedValueOnce(
      new Response(
        "<Error><Code>SignatureDoesNotMatch</Code><Message>mismatch</Message></Error>",
        { status: 403 },
      ),
    );
    await expect(uploader.validate()).rejects.toThrow("AccessKey Secret 错误");

    fetchMock.mockResolvedValueOnce(
      new Response(
        "<Error><Code>NoSuchBucket</Code><Message>missing</Message></Error>",
        { status: 404 },
      ),
    );
    await expect(uploader.validate()).rejects.toThrow("Bucket 不存在");

    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await expect(uploader.validate()).rejects.toThrow("跨域 CORS");
  });

  it("包含空格与中文的文件名在请求 URL 与返回地址中正确编码", async () => {
    const uploader = new AliyunUploader({ ...aliyunBase });
    const specialFile = new File(["x"], "测试 图片.png", { type: "image/png" });

    const url = await uploader.upload(specialFile);
    expect(url).toMatch(
      /^https:\/\/my-bucket\.oss-cn-hangzhou\.aliyuncs\.com\/\d+_%E6%B5%8B%E8%AF%95%20%E5%9B%BE%E7%89%87\.png$/,
    );
  });

  it("必填项为空时抛出明确提示", async () => {
    const uploader = new AliyunUploader({
      region: "",
      bucket: "my-bucket",
      accessKeyId: "ak",
      accessKeySecret: "sk",
    });

    await expect(uploader.validate()).rejects.toThrow("请完整填写");
  });
});

describe("腾讯云 COS 自定义域名", () => {
  const cosLocation = "my-bucket.cos.ap-guangzhou.myqcloud.com/x.png";

  beforeEach(() => {
    sdk.cosPutObject
      .mockReset()
      .mockImplementation((_params: unknown, callback: CosCallback) =>
        callback(null, { Location: cosLocation }),
      );
  });

  it("填写自定义域名后用域名拼接图片地址", async () => {
    const uploader = new TencentUploader({
      ...tencentBase,
      cdnHost: "https://cdn.example.com",
    });

    await expect(uploader.upload(imageFile())).resolves.toMatch(
      /^https:\/\/cdn\.example\.com\/\d+_demo\.png$/,
    );
  });

  it("兼容旧配置里存在 endpoint 的自定义域名", async () => {
    const uploader = new TencentUploader({
      ...tencentBase,
      endpoint: "https://legacy.example.com",
    });

    await expect(uploader.upload(imageFile())).resolves.toMatch(
      /^https:\/\/legacy\.example\.com\/\d+_demo\.png$/,
    );
  });

  it("不填自定义域名时返回 COS 返回的地址", async () => {
    const uploader = new TencentUploader({ ...tencentBase });

    await expect(uploader.upload(imageFile())).resolves.toBe(
      "https://my-bucket.cos.ap-guangzhou.myqcloud.com/x.png",
    );
  });

  it("配置了目录时自定义域名带目录拼接", async () => {
    const uploader = new TencentUploader({
      ...tencentBase,
      path: "blog",
      cdnHost: "https://cdn.example.com",
    });

    await expect(uploader.upload(imageFile())).resolves.toMatch(
      /^https:\/\/cdn\.example\.com\/blog\/\d+_demo\.png$/,
    );
  });
});

describe("七牛云存储区域映射", () => {
  beforeEach(() => {
    sdk.qiniuUpload.mockReset().mockReturnValue({
      subscribe: ({ complete }: { complete: (res: { key: string }) => void }) =>
        complete({ key: "123_demo.png" }),
    });
  });

  const uploadWithRegion = async (region?: string) => {
    const uploader = new QiniuUploader({ ...qiniuBase, region });
    await uploader.upload(imageFile());
    return sdk.qiniuUpload.mock.calls[0][4] as { region?: string };
  };

  it.each(["z0", "z1", "z2", "na0", "as0", "cn-east-2"])(
    "区域 %s 原样传给 SDK",
    async (region) => {
      expect(await uploadWithRegion(region)).toEqual({ region });
    },
  );

  it("未选择区域时按华东-浙江上传", async () => {
    expect((await uploadWithRegion()).region).toBe("z0");
  });

  it("SDK 不支持的区域不传区域，交由 SDK 识别", async () => {
    expect((await uploadWithRegion("ap-northeast-1")).region).toBeUndefined();
  });

  it("上传完成后返回 CDN 域名拼接的地址", async () => {
    const uploader = new QiniuUploader({ ...qiniuBase, region: "z0" });
    await expect(uploader.upload(imageFile())).resolves.toBe(
      "https://cdn.example.com/123_demo.png",
    );
  });
});
