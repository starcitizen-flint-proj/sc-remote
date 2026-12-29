import pathsData from "../../../catalog/paths/v1/paths.json";

export type PathValueType =
  | "number"
  | "integer"
  | "boolean"
  | "string"
  | "enum"
  | "integer-string"
  | "timestamp"
  | "array"
  | "object"
  | "map"
  | "unknown";

export type PathPresence = "always" | "optional";

export interface StatePathEntry {
  path: string;
  value_type: PathValueType;
  presence: PathPresence;
  curated: boolean;
  label?: string;
  summary?: string;
  unit?: string;
  enum_meanings?: Record<string, string>;
  recommended_components?: string[];
  contexts?: string[];
  notes?: string[];
}

export interface StatePathCatalog {
  version: number;
  source_schema: string;
  schema_version: number;
  state_roots: string[];
  paths: StatePathEntry[];
}

const catalog = pathsData as StatePathCatalog;
const byPath = new Map(catalog.paths.map((entry) => [entry.path, entry]));

export function listStatePaths(): StatePathEntry[] {
  return catalog.paths;
}

export function getStatePath(path: string): StatePathEntry | undefined {
  return byPath.get(path);
}

export function listCuratedStatePaths(): StatePathEntry[] {
  return catalog.paths.filter((entry) => entry.curated);
}
