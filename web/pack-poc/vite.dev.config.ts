import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vite";

import { lucideIconsPlugin } from "../vite.config";
import { pocFixturesPlugin } from "./fixtures-plugin";

const here = dirname(fileURLToPath(import.meta.url));
const webRoot = resolve(here, "..");

export default defineConfig({
  root: webRoot,
  plugins: [vue(), lucideIconsPlugin(), pocFixturesPlugin()],
  optimizeDeps: {
    include: ["@lucide/vue"],
  },
});
