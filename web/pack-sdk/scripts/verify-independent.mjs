import { spawnSync } from "node:child_process";
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const SDK_ROOT = resolve(HERE, "..");
const WEB_NODE_MODULES = resolve(SDK_ROOT, "..", "node_modules");
const tempRoot = mkdtempSync(join(tmpdir(), "sc-pack-sdk-independent-"));
try {
  const sdkCopy = join(tempRoot, "pack-sdk");
  cpSync(SDK_ROOT, sdkCopy, {
    recursive: true,
    filter: (source) => !source.includes("node_modules"),
  });
  // 独立作者只需安装 SDK 依赖；这里复用本机已安装的第三方依赖目录（不是宿主 src）。
  symlinkSync(WEB_NODE_MODULES, join(sdkCopy, "node_modules"), "dir");
  const outDir = join(tempRoot, "out", "partial-pack");
  mkdirSync(dirname(outDir), { recursive: true });
  const result = spawnSync(
    process.execPath,
    [
      join(sdkCopy, "build-pack.mjs"),
      "--src",
      join(sdkCopy, "examples", "partial-pack"),
      "--out",
      outDir,
    ],
    { cwd: tempRoot, encoding: "utf8" },
  );
  if ((result.status ?? 1) !== 0) {
    console.error(result.stdout);
    console.error(result.stderr);
    process.exit(result.status ?? 1);
  }
  console.log("[pack-sdk] 独立目录从零构建局部示例包通过");
} finally {
  rmSync(tempRoot, { recursive: true, force: true });
}
