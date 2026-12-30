import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

import vue from "@vitejs/plugin-vue";
import { build } from "vite";

import { finalizePackCss, scopedPackCssPostcss } from "./css-scope.mjs";
import { checkPackDirectory, validateManifestObject } from "./validate-pack.mjs";

function parseArgs(argv) {
  const result = {};
  for (let index = 0; index < argv.length; index += 1) {
    const key = argv[index];
    if (key?.startsWith("--")) {
      result[key.slice(2)] = argv[index + 1];
      index += 1;
    }
  }
  return result;
}

const args = parseArgs(process.argv.slice(2));
if (!args.src || !args.out) {
  console.error("用法：node build-pack.mjs --src <pack-src-dir> --out <out-dir> [--report <json>]");
  process.exit(2);
}
const srcDir = resolve(args.src);
const outDir = resolve(args.out);
const manifest = JSON.parse(readFileSync(join(srcDir, "manifest.json"), "utf8"));
const manifestErrors = validateManifestObject(manifest);
if (manifestErrors.length > 0) {
  console.error(`[build-pack] 清单无效：\n${manifestErrors.join("\n")}`);
  process.exit(1);
}

const moduleIds = [];
function recordGraph() {
  return {
    name: "sc-pack-record-graph",
    generateBundle(_options, bundle) {
      for (const item of Object.values(bundle)) {
        if (item.type === "chunk") moduleIds.push(...Object.keys(item.modules));
      }
    },
    writeBundle() {
      const cssPath = join(outDir, "pack.css");
      if (existsSync(cssPath)) {
        writeFileSync(cssPath, finalizePackCss(readFileSync(cssPath, "utf8"), manifest.id));
      }
    },
  };
}

await build({
  root: srcDir,
  base: "./",
  configFile: false,
  logLevel: "warn",
  plugins: [vue(), recordGraph()],
  css: {
    postcss: {
      plugins: [scopedPackCssPostcss(manifest.id, manifest.version)],
    },
  },
  build: {
    outDir,
    emptyOutDir: true,
    cssCodeSplit: false,
    assetsInlineLimit: 0,
    sourcemap: false,
    lib: {
      entry: resolve(srcDir, "index.ts"),
      name: "__SC_REMOTE_UI_PACK_SDK_OUTPUT__",
      formats: ["iife"],
      fileName: () => manifest.entry,
      cssFileName: "pack.css",
    },
    rollupOptions: {
      external: ["vue"],
      output: {
        globals: { vue: "__SC_REMOTE_UI_PACK_RUNTIME__" },
        assetFileNames: (assetInfo) => {
          const names = assetInfo.names ?? (assetInfo.name ? [assetInfo.name] : []);
          if (names.some((name) => name.endsWith(".css"))) return "pack.css";
          const original = names[0] ?? "asset";
          return `assets/${original.split(/[\\/]/).pop()}`;
        },
      },
    },
  },
});

copyFileSync(join(srcDir, "manifest.json"), join(outDir, "manifest.json"));
for (const asset of manifest.assets ?? []) {
  const target = join(outDir, asset);
  if (!existsSync(target)) {
    const source = join(srcDir, asset);
    if (!existsSync(source)) {
      console.error(`[build-pack] 缺少资源源文件：${asset}`);
      process.exit(1);
    }
    mkdirSync(dirname(target), { recursive: true });
    copyFileSync(source, target);
  }
}

const forbiddenModule = moduleIds.find(
  (module) =>
    module.includes("/web/src/") ||
    module.includes("node_modules/vue/") ||
    module.includes("node_modules\\vue\\"),
);
if (forbiddenModule !== undefined) {
  console.error(`[build-pack] 包构建引用了宿主源码或 Vue 源码：${forbiddenModule}`);
  process.exit(1);
}

const report = checkPackDirectory(outDir);
if (!report.ok) {
  console.error(`[build-pack] 产物校验失败：\n${report.errors.join("\n")}`);
  process.exit(1);
}
const safeModules = [...new Set(moduleIds)].sort().map((module) => {
  if (module.startsWith(srcDir)) return relative(srcDir, module).split("\\").join("/");
  if (module.startsWith("\0")) return `<virtual>${module.slice(1)}`;
  return `<external>${module.split(/[\\/]/).pop() ?? module}`;
});
const output = {
  id: manifest.id,
  version: manifest.version,
  files: report.files,
  totalBytes: report.totalBytes,
  sourceModules: safeModules,
};
if (args.report) {
  mkdirSync(dirname(resolve(args.report)), { recursive: true });
  writeFileSync(resolve(args.report), `${JSON.stringify(output, null, 2)}\n`);
}
console.log(JSON.stringify(output, null, 2));
