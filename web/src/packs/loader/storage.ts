import { isPlainObject } from "../../contracts";
import type { PackSelection } from "../api/pack";
import { BUILTIN_SELECTION } from "../api/pack";

export const PACK_SELECTION_STORAGE_KEY = "sc-remote.ui-pack.v1";
const PACK_ID = /^[a-z][a-z0-9-]{0,63}$/;

function defaultStorage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

export function isPackSelection(value: unknown): value is PackSelection {
  if (!isPlainObject(value)) return false;
  if (Object.keys(value).some((key) => key !== "source" && key !== "id")) return false;
  if (value.source === "builtin") return value.id === "default";
  if (value.source === "external") return typeof value.id === "string" && PACK_ID.test(value.id);
  return false;
}

export function loadPackSelection(storage: Storage | null = defaultStorage()): PackSelection {
  if (storage === null) return BUILTIN_SELECTION;
  let text: string | null;
  try {
    text = storage.getItem(PACK_SELECTION_STORAGE_KEY);
  } catch {
    return BUILTIN_SELECTION;
  }
  if (!text) return BUILTIN_SELECTION;
  let parsed: unknown;
  try {
    parsed = JSON.parse(text) as unknown;
  } catch {
    return BUILTIN_SELECTION;
  }
  return isPackSelection(parsed) ? { source: parsed.source, id: parsed.id } : BUILTIN_SELECTION;
}

export function savePackSelection(
  selection: PackSelection,
  storage: Storage | null = defaultStorage(),
): boolean {
  if (storage === null) return false;
  if (!isPackSelection(selection)) return false;
  try {
    storage.setItem(
      PACK_SELECTION_STORAGE_KEY,
      JSON.stringify({ source: selection.source, id: selection.id }),
    );
    return true;
  } catch {
    return false;
  }
}

export function selectionKey(selection: PackSelection): string {
  return `${selection.source}:${selection.id}`;
}

export function samePackSelection(left: PackSelection, right: PackSelection): boolean {
  return left.source === right.source && left.id === right.id;
}

export function forcedBuiltinFromSearch(search: string): boolean {
  return new URLSearchParams(search).get("ui-pack") === "builtin";
}
