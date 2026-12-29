import titleCatalog from "../../../catalog/presets/v1/components/title.json";
import textCatalog from "../../../catalog/presets/v1/components/text.json";
import iconCatalog from "../../../catalog/presets/v1/components/icon.json";
import lineCatalog from "../../../catalog/presets/v1/components/line.json";
import valueCatalog from "../../../catalog/presets/v1/components/value.json";
import progressBarCatalog from "../../../catalog/presets/v1/components/progress_bar.json";
import progressSegmentedCatalog from "../../../catalog/presets/v1/components/progress_segmented.json";
import progressFillCatalog from "../../../catalog/presets/v1/components/progress_fill.json";
import progressCircleCatalog from "../../../catalog/presets/v1/components/progress_circle.json";
import progressCircleSegmentedCatalog from "../../../catalog/presets/v1/components/progress_circle_segmented.json";
import traceCatalog from "../../../catalog/presets/v1/components/trace.json";
import lampCatalog from "../../../catalog/presets/v1/components/lamp.json";
import tapCatalog from "../../../catalog/presets/v1/components/tap.json";
import holdCatalog from "../../../catalog/presets/v1/components/hold.json";
import timedHoldCatalog from "../../../catalog/presets/v1/components/timed_hold.json";
import confirmCatalog from "../../../catalog/presets/v1/components/confirm.json";
import switchCatalog from "../../../catalog/presets/v1/components/switch.json";
import conceptsData from "../../../catalog/presets/v1/concepts.json";
import type { JsonValue } from "../contracts";
import type { ComponentInstance } from "../presets/types";

export interface CatalogFieldHelp {
  title: string;
  help: string;
  example?: JsonValue;
}

export interface ComponentCatalogEntry {
  component: string;
  component_version: number;
  title: string;
  kind: "display" | "static" | "input";
  summary: string;
  use_when: string[];
  avoid_when: string[];
  config: Record<string, CatalogFieldHelp>;
  binding?: string;
  action?: string;
  examples?: ComponentInstance[];
  pitfalls?: string[];
}

export interface CatalogTopic {
  id: string;
  title: string;
  summary: string;
  rules: string[];
  fields?: Record<string, CatalogFieldHelp>;
}

export interface PresetConcepts {
  version: number;
  title: string;
  topics: CatalogTopic[];
}

const componentList: ComponentCatalogEntry[] = [
  titleCatalog,
  textCatalog,
  iconCatalog,
  lineCatalog,
  valueCatalog,
  progressBarCatalog,
  progressSegmentedCatalog,
  progressFillCatalog,
  progressCircleCatalog,
  progressCircleSegmentedCatalog,
  traceCatalog,
  lampCatalog,
  tapCatalog,
  holdCatalog,
  timedHoldCatalog,
  confirmCatalog,
  switchCatalog,
] as ComponentCatalogEntry[];

export function getComponentCatalog(
  component: string,
  version = 1,
): ComponentCatalogEntry | undefined {
  return componentList.find(
    (entry) => entry.component === component && entry.component_version === version,
  );
}

export function listComponentCatalogs(): ComponentCatalogEntry[] {
  return [...componentList];
}

export function getPresetConcepts(): PresetConcepts {
  return conceptsData as PresetConcepts;
}

export function getFieldHelp(
  component: string,
  fieldPath: string,
  version = 1,
): CatalogFieldHelp | undefined {
  return getComponentCatalog(component, version)?.config[fieldPath];
}
