import type { JsonObject } from "../contracts";

export interface ComponentBinding {
  path: string;
}

export interface ActionBinding {
  action_name: string;
  mode: "tap" | "hold";
  hold_ms?: number;
  confirm_window_ms?: number;
}

export interface ComponentInstance {
  id: string;
  component: string;
  component_version: number;
  config: JsonObject;
  binding: ComponentBinding;
  action?: ActionBinding;
}

export interface PresetLayout {
  type: "grid";
  columns: number;
  gap?: number;
}

export interface Preset {
  schema_version: 1;
  name: string;
  description?: string;
  context_id?: string;
  layout: PresetLayout;
  components: ComponentInstance[];
}

export type PresetValidationResult =
  | { ok: true; preset: Preset }
  | { ok: false; errors: string[] };
