import { readdirSync } from "node:fs";
import { resolve } from "node:path";
import type { Plugin } from "vite";
import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vitest/config";

const ICONS_VIRTUAL_ID = "virtual:lucide-icons";
const ICON_NAMES_VIRTUAL_ID = "virtual:lucide-icon-names";
const RESOLVED_ICONS_ID = `\0${ICONS_VIRTUAL_ID}`;
const RESOLVED_NAMES_ID = `\0${ICON_NAMES_VIRTUAL_ID}`;

/**
 * 从锁定版本的 @lucide/vue 读取图标文件名，生成：
 * - virtual:lucide-icon-names：小体积图标名清单（同步校验/选择器用）
 * - virtual:lucide-icons：全量图标映射（由加载器按需懒加载为单个 chunk）
 */
function lucideIconsPlugin(): Plugin {
  let root = process.cwd();

  const readIconNames = (): string[] => {
    const iconsDir = resolve(root, "node_modules/@lucide/vue/dist/esm/icons");
    return readdirSync(iconsDir)
      .filter((file) => file.endsWith(".mjs") && file !== "index.mjs")
      .map((file) => file.slice(0, -".mjs".length))
      .sort();
  };

  return {
    name: "sc-remote-lucide-icons",
    configResolved(config) {
      root = config.root;
    },
    resolveId(id) {
      if (id === ICONS_VIRTUAL_ID) return RESOLVED_ICONS_ID;
      if (id === ICON_NAMES_VIRTUAL_ID) return RESOLVED_NAMES_ID;
      return null;
    },
    load(id) {
      if (id === RESOLVED_NAMES_ID) {
        return `export const iconNames = ${JSON.stringify(readIconNames())};`;
      }
      if (id === RESOLVED_ICONS_ID) {
        const names = readIconNames();
        const imports = names.map(
          (name, index) =>
            `import icon${index} from ${JSON.stringify(`@lucide/vue/dist/esm/icons/${name}.mjs`)};`,
        );
        const entries = names.map((name, index) => `${JSON.stringify(name)}: icon${index}`);
        return `${imports.join("\n")}\nexport const iconEntries = {${entries.join(",")}};`;
      }
      return null;
    },
  };
}

export default defineConfig({
  plugins: [vue(), lucideIconsPlugin()],
  build: {
    // 全量 Lucide 图标包按设计是单个懒加载 chunk（约 730KB）；不影响初始加载体积。
    chunkSizeWarningLimit: 800,
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
  },
});
