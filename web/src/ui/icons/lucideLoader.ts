import { h, type Component } from "vue";

import { iconNames } from "virtual:lucide-icon-names";

/**
 * Lucide 图标懒加载器。
 *
 * 图标名清单随加载器同步存在（体积很小）；全量图标组件在首次渲染图标时
 * 通过单个懒加载 chunk 拉取一次，之后按名取用。初始包不包含图标数据，
 * 不访问外部网络，版本锁定为当前安装的 @lucide/vue。
 */
const FALLBACK_ICON = "circle";
const KNOWN_ICON_NAMES = new Set(iconNames);

/** 无法从懒加载图标包获得组件时的最小 shield 回退实现。 */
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

let entriesPromise: Promise<Record<string, Component>> | null = null;
const iconCache = new Map<string, Promise<Component>>();

function loadEntries(): Promise<Record<string, Component>> {
  if (entriesPromise === null) {
    entriesPromise = import("virtual:lucide-icons")
      .then((module) => module.iconEntries)
      .catch(() => ({}));
  }
  return entriesPromise;
}

/** 合法 Lucide 名称以 kebab-case 小写英文表示。 */
export function normalizeLucideIconName(name: unknown): string | null {
  if (typeof name !== "string") return null;
  const normalized = name.trim().toLowerCase();
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(normalized)) return null;
  return normalized;
}

export function hasLucideIcon(name: unknown): boolean {
  const normalized = normalizeLucideIconName(name);
  return normalized !== null && KNOWN_ICON_NAMES.has(normalized);
}

/** 返回当前内置版本中实际存在的图标名；不存在或非法时回退 circle。 */
export function resolveLucideIconName(name: unknown): string {
  const normalized = normalizeLucideIconName(name);
  if (normalized !== null && KNOWN_ICON_NAMES.has(normalized)) return normalized;
  return FALLBACK_ICON;
}

export function listLucideIconNames(): string[] {
  return [...iconNames];
}

export function loadLucideIcon(name: unknown): Promise<Component> {
  const resolved = resolveLucideIconName(name);
  const cached = iconCache.get(resolved);
  if (cached !== undefined) return cached;

  const pending = loadEntries().then(
    (entries) => entries[resolved] ?? entries[FALLBACK_ICON] ?? InlineShieldFallback,
  );
  iconCache.set(resolved, pending);
  return pending;
}

/** 仅测试使用：清空图标包与组件缓存，便于验证加载失败回退。 */
export function __resetLucideIconCacheForTests(): void {
  entriesPromise = null;
  iconCache.clear();
}
