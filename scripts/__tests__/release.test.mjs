import assert from "node:assert/strict";
import test from "node:test";
import {
  buildReleasePlan,
  compareSemver,
  hasChangelogEntry,
  inspectHomepageWorkingTree,
  normalizeReleaseVersion,
  parseReleaseArgs,
  updatePackageVersionJson,
} from "../release.mjs";

test("规范化并校验 v2.x 版本号，拒绝非法格式和 v1.x", () => {
  assert.deepEqual(normalizeReleaseVersion("2.3.0"), {
    version: "2.3.0",
    tag: "v2.3.0",
    major: 2,
    isPrerelease: false,
  });
  assert.deepEqual(normalizeReleaseVersion("v2.3.0-beta.1"), {
    version: "2.3.0-beta.1",
    tag: "v2.3.0-beta.1",
    major: 2,
    isPrerelease: true,
  });
  assert.throws(() => normalizeReleaseVersion("1.6.2"), /v2\.x/);
  assert.throws(() => normalizeReleaseVersion("bad"), /非法版本号/);
});

test("SemVer 比较正确识别升级、相等、pre-release 与降级", () => {
  assert.equal(compareSemver("2.3.0", "2.2.0"), 1);
  assert.equal(compareSemver("2.2.0", "2.2.0"), 0);
  assert.equal(compareSemver("2.1.9", "2.2.0"), -1);
  assert.equal(compareSemver("2.3.0", "2.3.0-beta.1"), 1);
  assert.equal(compareSemver("2.3.0-beta.2", "2.3.0-beta.1"), 1);
  assert.equal(compareSemver("2.3.0-beta.1", "2.3.0"), -1);
});

test("解析 CLI 参数，默认 dry-run 并支持 --apply / --skip-checks / --homepage", () => {
  const dryRun = parseReleaseArgs(["2.3.0"], {});
  assert.equal(dryRun.help, false);
  assert.equal(dryRun.apply, false);
  assert.equal(dryRun.skipChecks, false);
  assert.equal(dryRun.tag, "v2.3.0");

  const applyRun = parseReleaseArgs(
    ["v2.3.0", "--apply", "--skip-checks", "--homepage", "/tmp/site"],
    {},
  );
  assert.equal(applyRun.apply, true);
  assert.equal(applyRun.skipChecks, true);
  assert.equal(applyRun.homepageDir, "/tmp/site");

  assert.equal(parseReleaseArgs(["--help"], {}).help, true);
  assert.throws(() => parseReleaseArgs(["2.3.0", "--unknown"], {}), /未知参数/);
  assert.throws(
    () => parseReleaseArgs(["2.3.0", "--homepage"], {}),
    /缺少目录参数/,
  );
});

test("精确匹配 changelog 中的目标版本标题，避免 beta 前缀误命中", () => {
  const text = [
    "# 更新日志",
    "",
    "## v2.3.0-beta.1 (2026-12-14)",
    "- 测试版",
    "",
    "## v2.2.0 (2026-12-14)",
    "- 正式版",
  ].join("\n");

  assert.equal(hasChangelogEntry(text, "v2.3.0-beta.1"), true);
  assert.equal(hasChangelogEntry(text, "v2.2.0"), true);
  assert.equal(hasChangelogEntry(text, "v2.3.0"), false);
});

test("保留首行前导空格并仅放行 changelog.md 改动，拦截无关脏文件", () => {
  assert.deepEqual(
    inspectHomepageWorkingTree(" M vp-docs/about/changelog.md\n"),
    {
      hasChangelogChange: true,
      unrelatedFiles: [],
    },
  );

  assert.deepEqual(
    inspectHomepageWorkingTree(
      " M vp-docs/about/changelog.md\n?? temp-note.txt\n M index.html\n",
    ),
    {
      hasChangelogChange: true,
      unrelatedFiles: ["temp-note.txt", "index.html"],
    },
  );
});

test("仅替换顶层 package.json version 字段，不受前置嵌套 version 干扰", () => {
  const raw = [
    "{",
    '  "name": "@wemd/web",',
    '  "meta": {',
    '    "version": "0.0.1"',
    "  },",
    '  "version": "2.2.0",',
    '  "scripts": {}',
    "}",
    "",
  ].join("\n");
  const updated = updatePackageVersionJson(raw, "2.3.0");
  const parsed = JSON.parse(updated);
  assert.equal(parsed.version, "2.3.0");
  assert.equal(parsed.meta.version, "0.0.1");
  assert.equal(updated.endsWith("\n"), true);
  assert.equal(updatePackageVersionJson(updated, "2.3.0"), updated);
});

test("按双仓实时状态生成发版计划，且本地门禁始终排在推官网之前", () => {
  const fullPlan = buildReleasePlan({
    version: "2.3.0",
    tag: "v2.3.0",
    currentWebVersion: "2.2.0",
    mainAhead: 0,
    homepageHasChangelogChange: true,
    homepageAhead: 0,
    skipChecks: false,
  });
  assert.deepEqual(
    fullPlan.map((step) => step.id),
    [
      "main-checks",
      "homepage-commit",
      "homepage-push",
      "main-bump-commit",
      "main-push",
      "main-tag-push",
    ],
  );

  // 官网已推且主仓版本已更新但尚未打 tag 时，仅补齐推送与打 tag
  const resumePlan = buildReleasePlan({
    version: "2.3.0",
    tag: "v2.3.0",
    currentWebVersion: "2.3.0",
    mainAhead: 1,
    homepageHasChangelogChange: false,
    homepageAhead: 0,
    skipChecks: true,
  });
  assert.deepEqual(
    resumePlan.map((step) => step.id),
    ["main-push", "main-tag-push"],
  );
});
