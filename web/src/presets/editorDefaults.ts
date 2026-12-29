import type { JsonObject } from "../contracts";
import type { ComponentPlacement, ComponentInstance, Preset } from "./types";

export const DEFAULT_COMPONENT_SIZE: Record<string, { w: number; h: number }> = {
  title: { w: 2, h: 1 },
  text: { w: 2, h: 1 },
  icon: { w: 2, h: 1 },
  line: { w: 2, h: 1 },
  value: { w: 4, h: 2 },
  progress_bar: { w: 4, h: 2 },
  progress_segmented: { w: 4, h: 2 },
  progress_fill: { w: 4, h: 2 },
  progress_circle: { w: 4, h: 2 },
  progress_circle_segmented: { w: 4, h: 2 },
  trace: { w: 4, h: 2 },
  lamp: { w: 4, h: 2 },
  tap: { w: 2, h: 1 },
  hold: { w: 2, h: 1 },
  timed_hold: { w: 2, h: 1 },
  confirm: { w: 2, h: 1 },
  switch: { w: 2, h: 1 },
};

export function componentSize(componentId: string): { w: number; h: number } {
  return DEFAULT_COMPONENT_SIZE[componentId] ?? { w: 2, h: 1 };
}

export function createDefaultConfig(componentId: string): JsonObject {
  switch (componentId) {
    case "title":
      return { content: "标题", align: "left", color: "Bright" };
    case "text":
      return { content: "文本", color: "Bright", scale: "auto", scroll: "auto" };
    case "icon":
      return { icon: "circle", color: "Bright" };
    case "line":
      return { color: "Base", strength: 0.5 };
    case "value":
      return { label: "数值", unit: "", precision: 0 };
    case "progress_bar":
      return { label: "进度", show_percentage: true, min: 0, max: 1 };
    case "progress_segmented":
      return {
        label: "进度",
        show_percentage: true,
        min: 0,
        max: 1,
        segments: 10,
        color_range_segmented: true,
      };
    case "progress_fill":
      return {
        label: "进度",
        show_percentage: true,
        min: 0,
        max: 1,
        orientation: "auto",
      };
    case "progress_circle":
      return { label: "进度", show_percentage: true, min: 0, max: 1 };
    case "progress_circle_segmented":
      return {
        label: "进度",
        show_percentage: true,
        min: 0,
        max: 1,
        segments: 10,
        color_range_segmented: true,
      };
    case "trace":
      return { label: "趋势", min: 0, max: 1, window_s: 30 };
    case "lamp":
      return { content: "状态", color: "Base" };
    case "tap":
    case "hold":
    case "timed_hold":
    case "confirm":
      return { label: "动作", icon: "circle", color: "Base", orientation: "auto" };
    case "switch":
      return { label: "开关", orientation: "auto" };
    default:
      return {};
  }
}

export function createDefaultBinding(componentId: string): JsonObject | undefined {
  switch (componentId) {
    case "value":
    case "progress_bar":
    case "progress_segmented":
    case "progress_fill":
    case "progress_circle":
    case "progress_circle_segmented":
      return { path: "vehicle.flight.instruments.speed" };
    case "trace":
      return { path: "vehicle.flight.instruments.speed" };
    case "switch":
      return {
        path: "vehicle.lights_enabled",
        cases: [
          { match: { eq: true }, state: "on" },
          { match: { eq: false }, state: "off" },
        ],
        default: { state: "off", enabled: false },
      };
    default:
      return undefined;
  }
}

export function createDefaultAction(componentId: string): JsonObject | undefined {
  switch (componentId) {
    case "tap":
    case "hold":
      return { action_name: "unassigned_action" };
    case "timed_hold":
      return { action_name: "unassigned_action", hold_ms: 1000 };
    case "confirm":
      return { action_name: "unassigned_action", confirm_window_ms: 3000 };
    case "switch":
      return {
        on: { action_name: "unassigned_action" },
        off: { action_name: "unassigned_action" },
      };
    default:
      return undefined;
  }
}

export function rectOverlaps(
  a: ComponentPlacement,
  b: ComponentPlacement,
): boolean {
  return (
    a.x < b.x + b.w &&
    a.x + a.w > b.x &&
    a.y < b.y + b.h &&
    a.y + a.h > b.y
  );
}

export function findFirstFreeSlot(
  components: readonly ComponentInstance[],
  columns: number,
  rows: number,
  w: number,
  h: number,
): { x: number; y: number } | null {
  if (w > columns || h > rows) return null;
  for (let y = 0; y <= rows - h; y += 1) {
    for (let x = 0; x <= columns - w; x += 1) {
      const candidate: ComponentPlacement = { x, y, w, h };
      if (!components.some((item) => rectOverlaps(candidate, item.placement))) {
        return { x, y };
      }
    }
  }
  return null;
}

export function uniqueComponentId(componentId: string, existing: readonly ComponentInstance[]): string {
  const used = new Set(existing.map((item) => item.id));
  let index = 1;
  while (used.has(`${componentId}-${index}`)) index += 1;
  return `${componentId}-${index}`;
}

export function createComponentInstance(
  componentId: string,
  placement: ComponentPlacement,
  preset: Preset,
): ComponentInstance {
  const id = uniqueComponentId(componentId, preset.components);
  const instance: ComponentInstance = {
    id,
    component: componentId,
    component_version: 1,
    placement,
    config: createDefaultConfig(componentId),
  };
  const binding = createDefaultBinding(componentId);
  if (binding !== undefined) instance.binding = binding;
  const action = createDefaultAction(componentId);
  if (action !== undefined) instance.action = action;
  return instance;
}
