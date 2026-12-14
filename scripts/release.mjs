#!/usr/bin/env node
/**
 * WeMD v2 一键发版脚本（默认 dry-run 只读预览，显式传入 --apply 才执行）。
 *
 * 用法：
 *   pnpm release 2.3.0
 *   pnpm release 2.3.0 --apply
 *   pnpm release v2.3.0 --apply --skip-checks
 *   pnpm release 2.3.0 --homepage ../WeMD-homepage
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_REPO_DIR = path.resolve(SCRIPT_DIR, "..");
const CHANGELOG_REL_PATH = "vp-docs/about/changelog.md";
const WEB_PKG_REL_PATH = "apps/web/package.json";
const SEMVER_RE = /^v?((\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?)$/;

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function parseSemverParts(raw) {
  const match = SEMVER_RE.exec(String(raw ?? "").trim());
  if (!match) {
    throw new Error(`非法版本号 "${raw}"，期望格式如 2.3.0 或 2.3.0-beta.1`);
  }
  return {
    version: match[1],
    major: Number(match[2]),
    minor: Number(match[3]),
    patch: Number(match[4]),
    prerelease: match[5] ? match[5].split(".") : [],
  };
}

/**
 * 比较两个 SemVer 版本号：返回 -1（a < b）、0（a == b）、1（a > b）。
 */
export function compareSemver(aRaw, bRaw) {
  const a = parseSemverParts(aRaw);
  const b = parseSemverParts(bRaw);

  for (const key of ["major", "minor", "patch"]) {
    if (a[key] !== b[key]) {
      return a[key] < b[key] ? -1 : 1;
    }
  }

  const aPre = a.prerelease;
  const bPre = b.prerelease;
  if (aPre.length === 0 && bPre.length === 0) return 0;
  if (aPre.length === 0) return 1;
  if (bPre.length === 0) return -1;

  const len = Math.max(aPre.length, bPre.length);
  for (let i = 0; i < len; i++) {
    if (i >= aPre.length) return -1;
    if (i >= bPre.length) return 1;
    const x = aPre[i];
    const y = bPre[i];
    if (x === y) continue;
    const xNum = /^\d+$/.test(x);
    const yNum = /^\d+$/.test(y);
    if (xNum && yNum) return Number(x) < Number(y) ? -1 : 1;
    if (xNum !== yNum) return xNum ? -1 : 1;
    return x < y ? -1 : 1;
  }
  return 0;
}

export function normalizeReleaseVersion(raw) {
  if (!raw || typeof raw !== "string") {
    throw new Error("请提供目标版本号，例如：pnpm release 2.3.0");
  }
  const parsed = parseSemverParts(raw);
  if (parsed.major !== 2) {
    throw new Error(
      `当前脚本仅支持 v2.x Tauri 发版（收到 v${parsed.version}）；v1.x 请手工同步 apps/electron/package.json`,
    );
  }
  return {
    version: parsed.version,
    tag: `v${parsed.version}`,
    major: parsed.major,
    isPrerelease: parsed.prerelease.length > 0,
  };
}

export function parseReleaseArgs(argv, env = process.env) {
  let versionArg = null;
  let apply = false;
  let skipChecks = false;
  let help = false;
  let homepageDir = env.WEMD_HOMEPAGE_DIR || null;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--apply") {
      apply = true;
    } else if (arg === "--skip-checks") {
      skipChecks = true;
    } else if (arg === "-h" || arg === "--help") {
      help = true;
    } else if (arg === "--homepage") {
      const next = argv[i + 1];
      if (!next || next.startsWith("-")) {
        throw new Error("--homepage 缺少目录参数");
      }
      homepageDir = next;
      i += 1;
    } else if (arg.startsWith("-")) {
      throw new Error(`未知参数：${arg}`);
    } else if (!versionArg) {
      versionArg = arg;
    } else {
      throw new Error(`多余的位置参数：${arg}`);
    }
  }

  if (help) {
    return { help: true };
  }

  const target = normalizeReleaseVersion(versionArg);
  return {
    help: false,
    ...target,
    apply,
    skipChecks,
    homepageDir: homepageDir
      ? path.resolve(homepageDir)
      : path.resolve(DEFAULT_REPO_DIR, "..", "WeMD-homepage"),
  };
}

export function hasChangelogEntry(changelogText, tag) {
  const headingRe = new RegExp(`^## ${escapeRegExp(tag)}(?: |$)`, "m");
  return headingRe.test(changelogText);
}

export function inspectHomepageWorkingTree(porcelainOutput) {
  const lines = porcelainOutput
    .split(/\r?\n/)
    .map((line) => line.trimEnd())
    .filter(Boolean);

  let hasChangelogChange = false;
  const unrelatedFiles = [];

  for (const line of lines) {
    // git status --porcelain 每行前 3 字符为 2 位状态码 + 1 位空格，不可 trim 前导空格
    const filePath = line.slice(3).trim();
    if (filePath === CHANGELOG_REL_PATH) {
      hasChangelogChange = true;
    } else {
      unrelatedFiles.push(filePath);
    }
  }

  return { hasChangelogChange, unrelatedFiles };
}

export function updatePackageVersionJson(rawJson, nextVersion) {
  const parsed = JSON.parse(rawJson);
  if (typeof parsed.version !== "string") {
    throw new Error("apps/web/package.json 缺少有效的 version 字段");
  }
  if (parsed.version === nextVersion) {
    return rawJson;
  }

  // 检测根对象第一个字段的缩进，并严格锚定顶层 "version"，避免命中嵌套依赖中的同名字段
  const rootIndentMatch = rawJson.match(/^\{\r?\n([ \t]+)"/m);
  const rootIndent = rootIndentMatch ? rootIndentMatch[1] : "  ";
  const versionFieldRe = new RegExp(
    `^(${escapeRegExp(rootIndent)}"version"\\s*:\\s*")([^"]+)(")`,
    "m",
  );
  if (!versionFieldRe.test(rawJson)) {
    throw new Error("无法在 apps/web/package.json 顶层定位 version 字段");
  }

  const updated = rawJson.replace(versionFieldRe, `$1${nextVersion}$3`);
  const reparsed = JSON.parse(updated);
  if (reparsed.version !== nextVersion) {
    throw new Error("更新后的 apps/web/package.json 版本校验失败");
  }
  return updated;
}

export function buildReleasePlan(state) {
  const steps = [];

  // 本地门禁必须先于任何提交与远端推送，防止检查失败时官网已提前上线新版本号
  if (!state.skipChecks) {
    steps.push({
      id: "main-checks",
      repo: "main",
      description: "运行本地质量门禁：pnpm lint && pnpm test",
    });
  }

  if (state.homepageHasChangelogChange) {
    steps.push({
      id: "homepage-commit",
      repo: "homepage",
      description: `提交官网更新日志：docs: 发布 ${state.tag} 更新日志`,
    });
  }

  if (state.homepageHasChangelogChange || state.homepageAhead > 0) {
    steps.push({
      id: "homepage-push",
      repo: "homepage",
      description: "推送官网仓库 main 到 origin/main",
    });
  }

  if (state.currentWebVersion !== state.version) {
    steps.push({
      id: "main-bump-commit",
      repo: "main",
      description: `更新 ${WEB_PKG_REL_PATH} 版本 ${state.currentWebVersion} -> ${state.version} 并提交 chore: 发布 ${state.tag}`,
    });
  }

  if (state.currentWebVersion !== state.version || state.mainAhead > 0) {
    steps.push({
      id: "main-push",
      repo: "main",
      description: "推送主仓库 main 到 origin/main",
    });
  }

  steps.push({
    id: "main-tag-push",
    repo: "main",
    description: `创建并推送 annotated tag ${state.tag} 触发三平台发版`,
  });

  return steps;
}

function runCommand(cmd, args, cwd, options = {}) {
  const stdio = options.inherit ? "inherit" : ["ignore", "pipe", "pipe"];
  const output = execFileSync(cmd, args, {
    cwd,
    encoding: "utf-8",
    stdio,
  });
  if (typeof output !== "string") return "";
  return options.trim === false ? output : output.trim();
}

function getBranchAheadBehind(repoDir) {
  runCommand("git", ["fetch", "origin", "main", "--quiet"], repoDir);
  const counts = runCommand(
    "git",
    ["rev-list", "--left-right", "--count", "origin/main...HEAD"],
    repoDir,
  );
  const [behindRaw, aheadRaw] = counts.split(/\s+/);
  return {
    behind: Number(behindRaw || 0),
    ahead: Number(aheadRaw || 0),
  };
}

function printUsage() {
  console.log(`用法：pnpm release <version> [选项]

示例：
  pnpm release 2.3.0                    # 只读预览（dry-run），检查全部前置条件
  pnpm release 2.3.0 --apply            # 正式执行发版
  pnpm release 2.3.0 --apply --skip-checks

选项：
  --apply              实际执行提交、推送与打 tag（默认仅预览）
  --skip-checks        跳过本地 pnpm lint && pnpm test
  --homepage <path>    指定 WeMD-homepage 仓库路径（默认 ../WeMD-homepage）
  -h, --help           显示帮助信息`);
}

function main() {
  const opts = parseReleaseArgs(process.argv.slice(2));
  if (opts.help) {
    printUsage();
    return;
  }

  const mainDir = DEFAULT_REPO_DIR;
  const homepageDir = opts.homepageDir;

  // 1. 校验主仓库状态
  const mainBranch = runCommand(
    "git",
    ["rev-parse", "--abbrev-ref", "HEAD"],
    mainDir,
  );
  if (mainBranch !== "main") {
    throw new Error(`主仓库当前分支为 ${mainBranch}，请切回 main 后再发版`);
  }

  const mainStatus = runCommand(
    "git",
    ["-c", "core.quotepath=false", "status", "--porcelain"],
    mainDir,
    { trim: false },
  );
  if (mainStatus.trim()) {
    throw new Error("主仓库工作区存在未提交改动，请先提交或清理后再发版");
  }

  const localTag = runCommand("git", ["tag", "-l", opts.tag], mainDir);
  if (localTag === opts.tag) {
    throw new Error(`主仓库本地已存在 tag ${opts.tag}`);
  }

  const remoteTag = runCommand(
    "git",
    ["ls-remote", "--tags", "origin", `refs/tags/${opts.tag}`],
    mainDir,
  );
  if (remoteTag) {
    throw new Error(`远端仓库已存在 tag ${opts.tag}`);
  }

  const mainSync = getBranchAheadBehind(mainDir);
  if (mainSync.behind > 0) {
    throw new Error(
      `主仓库落后 origin/main ${mainSync.behind} 个提交，请先 git pull --rebase`,
    );
  }

  const webPkgPath = path.join(mainDir, WEB_PKG_REL_PATH);
  const webPkgRaw = fs.readFileSync(webPkgPath, "utf-8");
  const currentWebVersion = JSON.parse(webPkgRaw).version;
  if (compareSemver(opts.version, currentWebVersion) < 0) {
    throw new Error(
      `目标版本 ${opts.version} 低于当前 ${WEB_PKG_REL_PATH} 版本 ${currentWebVersion}，禁止版本回退`,
    );
  }

  // 2. 校验官网仓库状态
  if (!fs.existsSync(path.join(homepageDir, ".git"))) {
    throw new Error(
      `未找到官网仓库：${homepageDir}（可用 --homepage 或 WEMD_HOMEPAGE_DIR 指定）`,
    );
  }

  const homepageBranch = runCommand(
    "git",
    ["rev-parse", "--abbrev-ref", "HEAD"],
    homepageDir,
  );
  if (homepageBranch !== "main") {
    throw new Error(
      `官网仓库当前分支为 ${homepageBranch}，请切回 main 后再发版`,
    );
  }

  const changelogPath = path.join(homepageDir, CHANGELOG_REL_PATH);
  if (!fs.existsSync(changelogPath)) {
    throw new Error(`未找到官网更新日志：${changelogPath}`);
  }
  const changelogText = fs.readFileSync(changelogPath, "utf-8");
  if (!hasChangelogEntry(changelogText, opts.tag)) {
    throw new Error(
      `${changelogPath} 中未找到 "## ${opts.tag}" 标题，请先补充本版本更新日志`,
    );
  }

  // 必须禁用 trim，避免吃掉首行未暂存状态码的前导空格（如 " M vp-docs/about/changelog.md"）
  const homepageStatus = runCommand(
    "git",
    ["-c", "core.quotepath=false", "status", "--porcelain"],
    homepageDir,
    { trim: false },
  );
  const homepageTree = inspectHomepageWorkingTree(homepageStatus);
  if (homepageTree.unrelatedFiles.length > 0) {
    throw new Error(
      `官网仓库存在无关未提交文件：${homepageTree.unrelatedFiles.join(", ")}`,
    );
  }

  const homepageSync = getBranchAheadBehind(homepageDir);
  if (homepageSync.behind > 0) {
    throw new Error(
      `官网仓库落后 origin/main ${homepageSync.behind} 个提交，请先 git pull --rebase`,
    );
  }

  // 3. 汇总计划
  const plan = buildReleasePlan({
    version: opts.version,
    tag: opts.tag,
    currentWebVersion,
    mainAhead: mainSync.ahead,
    homepageHasChangelogChange: homepageTree.hasChangelogChange,
    homepageAhead: homepageSync.ahead,
    skipChecks: opts.skipChecks,
  });

  console.log(
    `\n[WeMD Release] 目标版本：${opts.tag}（${opts.apply ? "APPLY 执行模式" : "DRY-RUN 预览模式"}）`,
  );
  console.log(`- 主仓库：${mainDir}（当前版本 ${currentWebVersion}）`);
  console.log(`- 官网仓库：${homepageDir}`);
  console.log("\n执行计划：");
  plan.forEach((step, idx) => {
    console.log(`  ${idx + 1}. ${step.description}`);
  });

  if (!opts.apply) {
    console.log(
      `\n前置检查全部通过。确认无误后执行：\n  pnpm release ${opts.version} --apply\n`,
    );
    return;
  }

  // 4. 正式执行
  for (const step of plan) {
    console.log(`\n==> ${step.description}`);
    if (step.id === "main-checks") {
      runCommand("pnpm", ["lint"], mainDir, { inherit: true });
      runCommand("pnpm", ["test"], mainDir, { inherit: true });
    } else if (step.id === "homepage-commit") {
      runCommand("git", ["add", CHANGELOG_REL_PATH], homepageDir, {
        inherit: true,
      });
      runCommand(
        "git",
        ["commit", "-m", `docs: 发布 ${opts.tag} 更新日志`],
        homepageDir,
        { inherit: true },
      );
    } else if (step.id === "homepage-push") {
      runCommand("git", ["push", "origin", "main"], homepageDir, {
        inherit: true,
      });
    } else if (step.id === "main-bump-commit") {
      const nextRaw = updatePackageVersionJson(webPkgRaw, opts.version);
      fs.writeFileSync(webPkgPath, nextRaw, "utf-8");
      runCommand("git", ["add", WEB_PKG_REL_PATH], mainDir, { inherit: true });
      runCommand("git", ["commit", "-m", `chore: 发布 ${opts.tag}`], mainDir, {
        inherit: true,
      });
    } else if (step.id === "main-push") {
      runCommand("git", ["push", "origin", "main"], mainDir, { inherit: true });
    } else if (step.id === "main-tag-push") {
      runCommand(
        "git",
        ["tag", "-a", opts.tag, "-m", `WeMD ${opts.tag}`],
        mainDir,
        { inherit: true },
      );
      runCommand("git", ["push", "origin", opts.tag], mainDir, {
        inherit: true,
      });
    }
  }

  console.log(
    `\n✓ ${opts.tag} 发版已触发！可用 \`gh run list --limit 5\` 查看三平台构建进度。`,
  );
}

const isMainEntry =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMainEntry) {
  try {
    main();
  } catch (error) {
    console.error(
      `\n[WeMD Release 失败] ${error instanceof Error ? error.message : String(error)}`,
    );
    process.exit(1);
  }
}
