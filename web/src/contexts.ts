/** 内置上下文的中文显示名（Context Engine 的 context_id 到 UI 文案）。 */
export const CONTEXT_LABELS: Readonly<Record<string, string>> = {
  menu_loading: "菜单/加载",
  turret: "炮塔",
  quantum_travel: "量子航行",
  mining: "采矿",
  salvage: "打捞",
  ship_combat: "舰船战斗",
  ship_flight: "舰船飞行",
  on_foot: "徒步",
};

export function contextLabel(contextId: string | null | undefined): string {
  if (!contextId) return "—";
  return CONTEXT_LABELS[contextId] ?? contextId;
}

/** 常驻栏竖栏用的上下文短名（2–4 个汉字）。 */
export const CONTEXT_SHORT_LABELS: Readonly<Record<string, string>> = {
  menu_loading: "菜单",
  turret: "炮塔",
  quantum_travel: "量子",
  mining: "采矿",
  salvage: "打捞",
  ship_combat: "战斗",
  ship_flight: "飞行",
  on_foot: "徒步",
};

/** 内置上下文对应的 Lucide 图标名。 */
export const CONTEXT_ICONS: Readonly<Record<string, string>> = {
  menu_loading: "menu",
  turret: "crosshair",
  quantum_travel: "orbit",
  mining: "pickaxe",
  salvage: "recycle",
  ship_combat: "swords",
  ship_flight: "plane",
  on_foot: "footprints",
};

export function contextShortLabel(contextId: string | null | undefined): string {
  if (!contextId) return "—";
  return CONTEXT_SHORT_LABELS[contextId] ?? contextLabel(contextId);
}

export function contextIcon(contextId: string | null | undefined): string {
  if (!contextId) return "compass";
  return CONTEXT_ICONS[contextId] ?? "compass";
}
