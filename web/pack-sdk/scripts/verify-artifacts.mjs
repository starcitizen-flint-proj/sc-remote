import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { checkPackDirectory } from "../validate-pack.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, "..", "..", "..");
const defaultDir = resolve(REPO_ROOT, "build", "ui-packs", "default");
const partialDir = resolve(REPO_ROOT, "build", "ui-packs", "examples", "partial-pack");
const settingsExample = resolve(
  REPO_ROOT,
  "build",
  "ui-packs",
  "examples",
  "partial-pack.settings.example.json",
);
const EXPECTED_KEYS = [
  "title@1","text@1","icon@1","line@1","value@1","lamp@1","progress_bar@1",
  "progress_segmented@1","progress_fill@1","progress_circle@1",
  "progress_circle_segmented@1","trace@1","tap@1","hold@1","timed_hold@1",
  "confirm@1","switch@1",
].sort();
for (const dir of [defaultDir, partialDir]) {
  const report = checkPackDirectory(dir);
  if (!report.ok) {
    console.error(report.errors.join("\n"));
    process.exit(1);
  }
}
const defaultManifest = JSON.parse(readFileSync(resolve(defaultDir, "manifest.json"), "utf8"));
if (JSON.stringify([...defaultManifest.components].sort()) !== JSON.stringify(EXPECTED_KEYS)) {
  console.error("默认包未覆盖全部 17 键");
  process.exit(1);
}
const partialManifest = JSON.parse(readFileSync(resolve(partialDir, "manifest.json"), "utf8"));
if (JSON.stringify(partialManifest.components) !== JSON.stringify(["value@1", "confirm@1"])) {
  console.error("局部示例包覆盖键不是 value@1 + confirm@1");
  process.exit(1);
}
if (!existsSync(settingsExample)) {
  console.error("缺少局部示例包参数示例文件");
  process.exit(1);
}
const exampleSettings = JSON.parse(readFileSync(settingsExample, "utf8"));
if (exampleSettings.glow !== 0.5 || exampleSettings.accent !== "#4aa8ff") {
  console.error("参数示例不是作者默认值");
  process.exit(1);
}
const defaultManifestBytes = readFileSync(resolve(defaultDir, "manifest.json"));
if (!defaultManifestBytes.length) process.exit(1);
console.log("[pack-sdk] 产物一致性检查通过：17 键默认包 + 局部示例包 + 参数示例");
