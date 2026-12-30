import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vite";

import { lucideIconsPlugin } from "../vite.config";

const here = dirname(fileURLToPath(import.meta.url));
const webRoot = resolve(here, "..");

export default defineConfig({
  root: webRoot,
  base: "/",
  plugins: [vue(), lucideIconsPlugin()],
  optimizeDeps: {
    include: ["@lucide/vue"],
  },
  build: {
    outDir: resolve(here, "dist-host"),
    emptyOutDir: true,
    chunkSizeWarningLimit: 800,
    rollupOptions: {
      input: resolve(webRoot, "poc-ui-packs.html"),
    },
  },
});
