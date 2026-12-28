import { h, type Component } from "vue";

/**
 * 全量 Lucide 图标的按名动态加载器。
 *
 * 每个图标通过独立的动态 import 加载，只使用当前锁定版本的 @lucide/vue；
 * 不访问外部网络，初始包不包含全量图标。
 */
const FALLBACK_ICON = "shield";

const loaders = import.meta.glob("../../../node_modules/@lucide/vue/dist/esm/icons/*.mjs", {
  import: "default",
}) as Record<string, () => Promise<Component>>;

const iconLoaders = new Map<string, () => Promise<Component>>();
for (const [path, load] of Object.entries(loaders)) {
  const fileName = path.slice(path.lastIndexOf("/") + 1);
  const name = fileName.replace(/\.mjs$/, "");
  // icons/index.mjs 是 Lucide 的全量重导出桶，不是图标；排除后避免被当作图标静态打包。
  if (name && name !== "index") iconLoaders.set(name, load);
}

/** 无法从动态模块获得组件时的最小 shield 回退实现。 */
const InlineShieldFallback: Component = () =>
  h(
    "svg",
    {
      xmlns: "http://www.w3.org/2000/svg",
      width: "24",
      height: "24",
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: "currentColor",
      "stroke-width": "2",
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
      "aria-hidden": "true",
    },
    [
      h("path", {
        d: "M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z",
      }),
    ],
  );

const iconCache = new Map<string, Promise<Component>>();

/** 合法 Lucide 名称以 kebab-case 小写英文表示。 */
export function normalizeLucideIconName(name: unknown): string | null {
  if (typeof name !== "string") return null;
  const normalized = name.trim().toLowerCase();
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(normalized)) return null;
  return normalized;
}

export function hasLucideIcon(name: unknown): boolean {
  const normalized = normalizeLucideIconName(name);
  return normalized !== null && iconLoaders.has(normalized);
}

/** 返回当前内置版本中实际存在的图标名；不存在或非法时回退 shield。 */
export function resolveLucideIconName(name: unknown): string {
  const normalized = normalizeLucideIconName(name);
  if (normalized !== null && iconLoaders.has(normalized)) return normalized;
  return FALLBACK_ICON;
}

export function listLucideIconNames(): string[] {
  return [...iconLoaders.keys()].sort();
}

export function loadLucideIcon(name: unknown): Promise<Component> {
  const resolved = resolveLucideIconName(name);
  const cached = iconCache.get(resolved);
  if (cached !== undefined) return cached;

  const loader = iconLoaders.get(resolved) ?? iconLoaders.get(FALLBACK_ICON);
  const pending = (loader ? loader() : Promise.reject(new Error("lucide icons unavailable"))).catch(
    () => InlineShieldFallback,
  );
  iconCache.set(resolved, pending);
  return pending;
}

/** 仅测试使用：清空组件缓存，便于验证加载失败回退。 */
export function __resetLucideIconCacheForTests(): void {
  iconCache.clear();
}
