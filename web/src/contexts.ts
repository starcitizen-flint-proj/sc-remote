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
