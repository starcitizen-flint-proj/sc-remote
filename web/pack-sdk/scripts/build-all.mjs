import { spawnSync } from "node:child_process";
import { mkdirSync, rmSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const SDK_ROOT = resolve(HERE, "..");
const REPO_ROOT = resolve(SDK_ROOT, "..", "..");
const BUILD_ROOT = resolve(REPO_ROOT, "build", "ui-packs");

function run(args) {
  const result = spawnSync(process.execPath, args, {
    stdio: "inherit",
    cwd: SDK_ROOT,
  });
  if ((result.status ?? 1) !== 0) process.exit(result.status ?? 1);
}

rmSync(BUILD_ROOT, { recursive: true, force: true });
mkdirSync(BUILD_ROOT, { recursive: true });

const partialSrc = resolve(SDK_ROOT, "examples", "partial-pack");
const partialOut = resolve(BUILD_ROOT, "examples", "partial-pack");
run([
  resolve(SDK_ROOT, "build-pack.mjs"),
  "--src",
  partialSrc,
  "--out",
  partialOut,
  "--report",
  resolve(BUILD_ROOT, "examples", "partial-pack.build.json"),
]);
run([
  resolve(SDK_ROOT, "settings-example.mjs"),
  partialOut,
  resolve(BUILD_ROOT, "examples", "partial-pack.settings.example.json"),
]);
run([resolve(SDK_ROOT, "scripts", "build-default-pack.mjs")]);
run([resolve(SDK_ROOT, "validate-pack.mjs"), resolve(BUILD_ROOT, "default")]);
run([resolve(SDK_ROOT, "validate-pack.mjs"), partialOut]);
console.log("[pack-sdk] 默认包与局部示例包构建及校验通过");
