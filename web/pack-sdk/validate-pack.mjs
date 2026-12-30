import { existsSync, lstatSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import Ajv2020 from "ajv/dist/2020.js";

import { validateSvgText } from "./svg-whitelist.mjs";

const SDK_ROOT = dirname(fileURLToPath(import.meta.url));
const SCHEMA_PATH = resolve(SDK_ROOT, "schema/pack.schema.json");
const ALLOWED_ASSET_SUFFIXES = new Set([".png", ".webp", ".woff2", ".svg"]);
export const PACK_BUDGETS = {
  manifestBytes: 64 * 1024,
  entryBytes: 256 * 1024,
  styleBytes: 128 * 1024,
  assetBytes: 512 * 1024,
  totalBytes: 2 * 1024 * 1024,
  assetCount: 64,
};
const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;
const SETTING_KEY = /^[a-z][A-Za-z0-9]*$/;

let cachedValidate = null;
function manifestValidator() {
  if (cachedValidate === null) {
    const schema = JSON.parse(readFileSync(SCHEMA_PATH, "utf8"));
    const ajv = new Ajv2020({ strict: true, allErrors: true });
    cachedValidate = ajv.compile(schema);
  }
  return cachedValidate;
}

export function validateManifestObject(manifest) {
  const errors = [];
  if (typeof manifest !== "object" || manifest === null || Array.isArray(manifest)) {
    return ["manifest 必须是对象"];
  }
  const validate = manifestValidator();
  if (!validate(manifest)) {
    for (const error of validate.errors ?? []) {
      errors.push(`${error.instancePath || "$"}: ${error.message ?? error.keyword}`);
    }
  }
  if (typeof manifest.name === "string" && [...manifest.name].some((ch) => ch.charCodeAt(0) < 32)) {
    errors.push("name 不允许控制字符");
  }
  const settings = manifest.settings;
  if (settings && typeof settings === "object") {
    for (const [key, definition] of Object.entries(settings)) {
      if (!SETTING_KEY.test(key)) errors.push(`settings.${key}: 非法键名`);
      if (typeof definition !== "object" || definition === null) continue;
      const kind = definition.type;
      const defaultValue = definition.default;
      if (kind === "number") {
        if (!(definition.min <= definition.max)) errors.push(`settings.${key}: min 大于 max`);
        if (
          typeof defaultValue !== "number" ||
          !Number.isFinite(defaultValue) ||
          defaultValue < definition.min ||
          defaultValue > definition.max
        ) {
          errors.push(`settings.${key}: default 超出范围`);
        }
      } else if (kind === "enum") {
        if (!Array.isArray(definition.values) || !definition.values.includes(defaultValue)) {
          errors.push(`settings.${key}: default 不在 values 中`);
        }
      } else if (kind === "color") {
        if (typeof defaultValue !== "string" || !HEX_COLOR.test(defaultValue)) {
          errors.push(`settings.${key}: default 不是 #rrggbb`);
        }
      }
    }
  }
  return errors;
}

function walkFiles(dir, base = dir, out = []) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const stat = lstatSync(full);
    if (stat.isSymbolicLink()) {
      out.push({ file: relative(base, full).split("\\").join("/"), symlink: true });
      continue;
    }
    if (stat.isDirectory()) walkFiles(full, base, out);
    else out.push({ file: relative(base, full).split("\\").join("/"), size: stat.size });
  }
  return out;
}

export function checkPackDirectory(dir) {
  const root = resolve(dir);
  const errors = [];
  const manifestPath = join(root, "manifest.json");
  if (!existsSync(manifestPath)) {
    return { ok: false, errors: ["缺少 manifest.json"], files: [], totalBytes: 0 };
  }
  let manifest;
  try {
    const raw = readFileSync(manifestPath);
    if (raw.length > PACK_BUDGETS.manifestBytes) errors.push("manifest.json 超过预算");
    manifest = JSON.parse(raw.toString("utf8"));
  } catch (error) {
    return { ok: false, errors: [`manifest.json 无法解析：${error.message}`], files: [], totalBytes: 0 };
  }
  errors.push(...validateManifestObject(manifest));
  if (errors.length > 0) return { ok: false, errors, files: [], totalBytes: 0 };

  const declared = [
    manifest.entry,
    ...(manifest.styles ?? []),
    ...(manifest.assets ?? []),
  ];
  const expected = new Set(["manifest.json", ...declared]);
  const actual = walkFiles(root);
  for (const entry of actual) {
    if (entry.symlink) errors.push(`不允许符号链接：${entry.file}`);
    if (!expected.has(entry.file)) errors.push(`存在未声明文件：${entry.file}`);
  }
  const seen = new Set();
  for (const file of declared) {
    if (/^(?:\/|.*\\)/.test(file) || file.split("/").some((part) => part === "" || part === "." || part === "..")) {
      errors.push(`非法声明路径：${file}`);
      continue;
    }
    const folded = file.toLowerCase();
    if (seen.has(folded)) errors.push(`重复声明文件：${file}`);
    seen.add(folded);
    const full = join(root, file);
    if (!existsSync(full) || !lstatSync(full).isFile()) {
      errors.push(`缺少声明文件：${file}`);
    }
  }
  for (const asset of manifest.assets ?? []) {
    const suffix = asset.slice(asset.lastIndexOf(".")).toLowerCase();
    if (!ALLOWED_ASSET_SUFFIXES.has(suffix)) errors.push(`不支持的资源类型：${asset}`);
  }
  if ((manifest.assets ?? []).length > PACK_BUDGETS.assetCount) errors.push("资源数量超过预算");
  if (errors.length > 0) return { ok: false, errors, files: [], totalBytes: 0 };

  const sizes = new Map(actual.map((entry) => [entry.file, entry.size ?? 0]));
  const entrySize = sizes.get(manifest.entry) ?? 0;
  if (entrySize > PACK_BUDGETS.entryBytes) errors.push("入口超过预算");
  for (const style of manifest.styles ?? []) {
    if ((sizes.get(style) ?? 0) > PACK_BUDGETS.styleBytes) errors.push(`样式超过预算：${style}`);
  }
  for (const asset of manifest.assets ?? []) {
    if ((sizes.get(asset) ?? 0) > PACK_BUDGETS.assetBytes) errors.push(`单资源超过预算：${asset}`);
  }
  const totalBytes = [...sizes.values()].reduce((sum, size) => sum + size, 0);
  if (totalBytes > PACK_BUDGETS.totalBytes) errors.push("包总体积超过预算");

  for (const asset of manifest.assets ?? []) {
    if (asset.toLowerCase().endsWith(".svg")) {
      const svgErrors = validateSvgText(readFileSync(join(root, asset), "utf8"));
      for (const issue of svgErrors) errors.push(`${asset}: ${issue}`);
    }
  }

  const scopeMarker = `[data-sc-ui-pack="${manifest.id}@${manifest.version}"]`;
  for (const style of manifest.styles ?? []) {
    const css = readFileSync(join(root, style), "utf8");
    if (!css.includes(scopeMarker)) errors.push(`${style}: 缺少包级作用域前缀`);
    if (/@import\b/.test(css)) errors.push(`${style}: 不允许 @import`);
    for (const match of css.matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)/gi)) {
      const target = match[1] ?? "";
      if (!target.startsWith("./") && !target.startsWith("#")) {
        errors.push(`${style}: 只允许 ./ 相对资源 URL：${target}`);
      }
    }
  }
  const js = readFileSync(join(root, manifest.entry), "utf8");
  if (!js.includes("__SC_REMOTE_UI_PACK_RUNTIME__")) errors.push("pack.js 未使用宿主 Vue 运行时全局");
  if (/function\s+createElementBlock\b|const\s+createElementBlock\s*=/.test(js)) {
    errors.push("pack.js 疑似包含第二份 Vue 运行时");
  }
  const allText = [js, ...(manifest.styles ?? []).map((s) => readFileSync(join(root, s), "utf8"))].join("\n");
  if (/https?:\/\/(?!www\.w3\.org\/2000\/svg)/.test(allText)) {
    errors.push("包内容依赖外部网络资源");
  }

  return {
    ok: errors.length === 0,
    errors,
    manifest,
    files: actual
      .map((entry) => ({ file: entry.file, bytes: sizes.get(entry.file) ?? 0 }))
      .sort((a, b) => a.file.localeCompare(b.file)),
    totalBytes,
  };
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const target = process.argv[2];
  if (!target) {
    console.error("用法：node validate-pack.mjs <pack-dir>");
    process.exit(2);
  }
  const report = checkPackDirectory(target);
  console.log(JSON.stringify(report, null, 2));
  process.exit(report.ok ? 0 : 1);
}
