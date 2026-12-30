import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Plugin } from "vite";
import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vitest/config";

const ICONS_VIRTUAL_ID = "virtual:lucide-icons";
const ICON_NAMES_VIRTUAL_ID = "virtual:lucide-icon-names";
const RESOLVED_ICONS_ID = `\0${ICONS_VIRTUAL_ID}`;
const RESOLVED_NAMES_ID = `\0${ICON_NAMES_VIRTUAL_ID}`;

interface IconPair {
  kebab: string;
  pascal: string;
}

/**
 * 从锁定版本的 @lucide/vue 读取图标清单，生成：
 * - virtual:lucide-icon-names：小体积图标名清单（同步校验/选择器用）
 * - virtual:lucide-icons：全量图标映射（由加载器按需懒加载为单个 chunk）
 *
 * 图标组件统一从 `@lucide/vue` 的 `icons` 导出取用，避免逐个深度导入图标模块；
 * 这样开发态只会预构建一个依赖，生产构建仍会按需拆成一个懒加载 chunk。
 */
export function lucideIconsPlugin(): Plugin {
  let root = process.cwd();

  const readIconPairs = (): IconPair[] => {
    const indexFile = resolve(root, "node_modules/@lucide/vue/dist/esm/icons/index.mjs");
    const source = readFileSync(indexFile, "utf8");
    const pairs: IconPair[] = [];
    const pattern = /export \{ default as ([A-Za-z0-9_$]+) \} from '\.\/([^']+)\.mjs';/g;
    for (const match of source.matchAll(pattern)) {
      const pascal = match[1];
      const kebab = match[2];
      if (pascal !== undefined && kebab !== undefined) pairs.push({ kebab, pascal });
    }
    return pairs.sort((left, right) => left.kebab.localeCompare(right.kebab));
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
        const names = readIconPairs().map((pair) => pair.kebab);
        return `export const iconNames = ${JSON.stringify(names)};`;
      }
      if (id === RESOLVED_ICONS_ID) {
        const pairs = readIconPairs();
        const entries = pairs.map(
          ({ kebab, pascal }) => `${JSON.stringify(kebab)}: icons.${pascal}`,
        );
        return `import { icons } from "@lucide/vue";\nexport const iconEntries = {${entries.join(",")}};`;
      }
      return null;
    },
  };
}

export default defineConfig({
  plugins: [vue(), lucideIconsPlugin()],
  optimizeDeps: {
    include: ["@lucide/vue"],
  },
  build: {
    // 全量 Lucide 图标包按设计是单个懒加载 chunk（约 730KB）；不影响初始加载体积。
    chunkSizeWarningLimit: 800,
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
  },
});
