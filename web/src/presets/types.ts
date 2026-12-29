import type { JsonObject } from "../contracts";

export type PresetColor =
  | "Bright"
  | "Base"
  | "Accent1"
  | "Accent2"
  | "Positive"
  | "Moderate"
  | "Critical"
  | "Disabled";

export type PresetOrientation = "auto" | "horizontal" | "vertical";

export interface PresetStyle {
  border: boolean;
  background: boolean;
}

export interface PresetLayout {
  type: "grid";
  columns: number;
  rows: number;
  cell_size: number;
}

export interface ComponentPlacement {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ComponentInstance {
  id: string;
  component: string;
  component_version: number;
  placement: ComponentPlacement;
  config?: JsonObject;
  binding?: JsonObject;
  action?: JsonObject;
}

export interface Preset {
  schema_version: 1;
  name: string;
  description?: string;
  context_id?: string;
  style: PresetStyle;
  layout: PresetLayout;
  components: ComponentInstance[];
}

export type PresetDiagnosticSeverity = "error" | "warning";

export interface PresetDiagnostic {
  severity: PresetDiagnosticSeverity;
  code: string;
  /** JSONPath 风格的位置，例如 $.components[0].config.color_range */
  path: string;
  message: string;
}

export type PresetValidationResult =
  | { ok: true; preset: Preset; diagnostics: PresetDiagnostic[] }
  | { ok: false; errors: string[]; diagnostics: PresetDiagnostic[] };
