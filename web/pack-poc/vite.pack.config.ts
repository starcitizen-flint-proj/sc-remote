import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import vue from "@vitejs/plugin-vue";
import { defineConfig, type Plugin } from "vite";

import { finalizePackCss, scopedPackCssPostcss } from "./scripts/css-scope";

const here = dirname(fileURLToPath(import.meta.url));
const packRoot = resolve(here, "pack-src");
const outDir = resolve(here, "dist/packs/poc-pack");
const graphPath = resolve(here, ".generated/pack-build-graph.json");

function recordGraph(): Plugin {
  return {
    name: "poc-record-pack-graph",
    writeBundle() {
      const cssPath = resolve(outDir, "pack.css");
      if (existsSync(cssPath)) {
        writeFileSync(cssPath, finalizePackCss(readFileSync(cssPath, "utf8"), "poc-pack"));
      }
    },
    generateBundle(_options, bundle) {
      const chunks = Object.values(bundle);
      const modules: string[] = [];
      for (const item of chunks) {
        if (item.type === "chunk") {
          modules.push(...Object.keys(item.modules));
        }
      }
      modules.sort();
      mkdirSync(dirname(graphPath), { recursive: true });
      writeFileSync(
        graphPath,
        `${JSON.stringify(
          {
            generatedAt: new Date().toISOString(),
            modules,
            outputs: chunks.map((item) => ({
              fileName: item.fileName,
              type: item.type,
            })),
          },
          null,
          2,
        )}\n`,
      );
    },
  };
}

export default defineConfig({
  root: packRoot,
  base: "./",
  plugins: [vue(), recordGraph()],
  css: {
    postcss: {
      plugins: [scopedPackCssPostcss("poc-pack", "1.0.0")],
    },
  },
  build: {
    outDir,
    emptyOutDir: true,
    cssCodeSplit: false,
    assetsInlineLimit: 0,
    sourcemap: false,
    lib: {
      entry: resolve(packRoot, "index.ts"),
      name: "__SC_REMOTE_UI_PACK_POC_OUTPUT__",
      formats: ["iife"],
      fileName: () => "pack.js",
    },
    rollupOptions: {
      external: ["vue"],
      output: {
        globals: {
          vue: "__SC_REMOTE_UI_PACK_RUNTIME__",
        },
        assetFileNames: (assetInfo) => {
          if (assetInfo.names?.some((name) => name.endsWith(".css"))) return "pack.css";
          const original = assetInfo.names?.[0] ?? assetInfo.name ?? "asset";
          const base = original.split(/[\\/]/).pop() ?? original;
          return `assets/${base}`;
        },
      },
    },
  },
});
