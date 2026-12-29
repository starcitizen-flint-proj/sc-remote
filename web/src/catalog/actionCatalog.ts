import actionsData from "../../../catalog/actions/v1/actions.json";

export interface ActionCatalogEntry {
  action_name: string;
  category: string;
  label: string;
  summary: string;
  related_paths?: string[];
  notes?: string[];
}

export interface ActionCatalog {
  version: number;
  title: string;
  notes: string[];
  actions: ActionCatalogEntry[];
}

const catalog = actionsData as ActionCatalog;
const byName = new Map(catalog.actions.map((entry) => [entry.action_name, entry]));

export function listActionCatalog(): ActionCatalogEntry[] {
  return catalog.actions;
}

export function getActionCatalogEntry(actionName: string): ActionCatalogEntry | undefined {
  return byName.get(actionName);
}

export function getActionCatalog(): ActionCatalog {
  return catalog;
}
