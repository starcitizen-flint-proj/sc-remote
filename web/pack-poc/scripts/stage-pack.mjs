import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const packRoot = resolve(here, "..");
const src = resolve(packRoot, "pack-src");
const out = resolve(packRoot, "dist/packs/poc-pack");
const manifest = JSON.parse(readFileSync(resolve(src, "manifest.json"), "utf8"));
const graph = JSON.parse(readFileSync(resolve(packRoot, ".generated/pack-build-graph.json"), "utf8"));

function fail(message) {
  console.error(`[stage-pack] ${message}`);
  process.exit(1);
}

for (const asset of manifest.assets) {
  const target = resolve(out, asset);
  if (!existsSync(target)) {
    const source = resolve(src, asset);
    if (!existsSync(source)) fail(`缺少资源源文件：${asset}`);
    mkdirSync(dirname(target), { recursive: true });
    copyFileSync(source, target);
  }
}

copyFileSync(resolve(src, "manifest.json"), resolve(out, "manifest.json"));

const expectedFiles = new Set([
  manifest.entry,
  ...manifest.styles,
  ...manifest.assets,
  "manifest.json",
]);
const actualFiles = [];
function walk(dir, base = dir) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, base);
    else actualFiles.push(relative(base, full).split("\\").join("/"));
  }
}
walk(out);

const unexpected = actualFiles.filter((file) => !expectedFiles.has(file));
if (unexpected.length > 0) fail(`构建产物含未声明文件：${unexpected.join(", ")}`);
for (const file of expectedFiles) {
  if (!existsSync(resolve(out, file))) fail(`缺少声明文件：${file}`);
}

const packJs = readFileSync(resolve(out, manifest.entry), "utf8");
if (!packJs.includes("__SC_REMOTE_UI_PACK_RUNTIME__")) {
  fail("pack.js 未使用宿主 Vue 运行时全局，可能打进了第二份 Vue");
}
if (/function\s+createElementBlock\b|const\s+createElementBlock\s*=/.test(packJs)) {
  fail("pack.js 疑似包含 Vue 运行时实现");
}
const forbiddenModule = graph.modules.find(
  (module) =>
    (module.includes("/src/") && !module.startsWith(packRoot)) ||
    module.includes("node_modules/vue/") ||
    module.includes("node_modules\\vue\\"),
);
if (forbiddenModule !== undefined) fail(`包构建引用了宿主源码或 Vue 源码：${forbiddenModule}`);

function sanitizeModule(module) {
  if (module.startsWith(packRoot)) {
    return relative(packRoot, module).split("\\").join("/");
  }
  if (module.startsWith("\0")) return `<virtual>${module.slice(1)}`;
  return `<external>${module.split(/[\\/]/).pop() ?? module}`;
}

const packCss = readFileSync(resolve(out, manifest.styles[0]), "utf8");
if (!packCss.includes(`[data-sc-ui-pack="${manifest.id}@${manifest.version}"]`)) {
  fail("pack.css 未见包级作用域前缀");
}
const keyframes = [...packCss.matchAll(/@keyframes\s+([A-Za-z0-9_-]+)/g)].map((match) => match[1]);
if (keyframes.length === 0 || keyframes.some((name) => !name.startsWith(`${manifest.id}-`))) {
  fail(`pack.css 动画名未统一加包名前缀：${keyframes.join(", ")}`);
}
for (const match of packCss.matchAll(/animation(?:-name)?\s*:\s*([^;}]+)/g)) {
  const value = match[1] ?? "";
  for (const name of value.match(/[A-Za-z][A-Za-z0-9_-]*/g) ?? []) {
    if (["ease", "ease-out", "ease-in", "linear", "infinite", "both", "forwards", "backwards", "var"].includes(name)) continue;
    if (keyframes.every((keyframe) => !value.includes(keyframe)) && !value.includes("var(")) {
      fail(`pack.css animation 未引用包名前缀关键帧：${value}`);
    }
    break;
  }
}
for (const missing of [".poc-value", ".poc-confirm"]) {
  const unprefixed = new RegExp(`(^|\\})\\s*${missing.replace(".", "\\.")}[^=]`).test(packCss);
  if (unprefixed) fail(`pack.css 存在未加包级作用域的选择器：${missing}`);
}

const sizeOf = (file) => statSync(resolve(out, file)).size;
const report = {
  id: manifest.id,
  version: manifest.version,
  files: [...expectedFiles].sort().map((file) => ({ file, bytes: sizeOf(file) })),
  totalBytes: [...expectedFiles].reduce((sum, file) => sum + sizeOf(file), 0),
  sourceModules: graph.modules.length,
  sourceModuleIds: graph.modules.map(sanitizeModule),
};
writeFileSync(resolve(packRoot, "reports/pack-build.json"), `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify(report, null, 2));
