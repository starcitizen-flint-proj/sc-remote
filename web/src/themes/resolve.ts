import { isPlainObject } from "../contracts";
import { BASELINE_THEME } from "./baseline";
import {
  buildManufacturerAliasMap,
  findTheme,
  normalizeAlias,
} from "./catalog";
import { THEME_SLOT_NAMES } from "./types";
import type {
  ThemeCatalog,
  ThemePalette,
  ThemeSettings,
  ThemeSlotName,
} from "./types";

export function formatSlotCssVariable(name: ThemeSlotName): string {
  const kebab = name.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase();
  return `--sc-${kebab}`;
}

export const THEME_SLOT_CSS_VARIABLES: Readonly<Record<ThemeSlotName, string>> = {
  Base: formatSlotCssVariable("Base"),
  Positive: formatSlotCssVariable("Positive"),
  Moderate: formatSlotCssVariable("Moderate"),
  Critical: formatSlotCssVariable("Critical"),
  Accent1: formatSlotCssVariable("Accent1"),
  Accent2: formatSlotCssVariable("Accent2"),
  Bright: formatSlotCssVariable("Bright"),
  Selected: formatSlotCssVariable("Selected"),
  Disabled: formatSlotCssVariable("Disabled"),
  Background: formatSlotCssVariable("Background"),
  ContactNeutral: formatSlotCssVariable("ContactNeutral"),
  ContactParty: formatSlotCssVariable("ContactParty"),
  ContactPositiveRep: formatSlotCssVariable("ContactPositiveRep"),
  ContactNegativeRep: formatSlotCssVariable("ContactNegativeRep"),
  ContactAgressive: formatSlotCssVariable("ContactAgressive"),
  ContactUnknown: formatSlotCssVariable("ContactUnknown"),
  MissionObjectives: formatSlotCssVariable("MissionObjectives"),
};

export function themeCssVariables(palette: ThemePalette): Record<string, string> {
  const variables: Record<string, string> = {};
  for (const name of THEME_SLOT_NAMES) {
    variables[THEME_SLOT_CSS_VARIABLES[name]] = palette.slots[name];
  }
  return variables;
}

export function resolveSpecifiedTheme(
  catalog: ThemeCatalog | null,
  specifiedThemeId: string,
): ThemePalette {
  if (catalog !== null) {
    const specified = findTheme(catalog, specifiedThemeId);
    if (specified) return specified;
    const fallback = findTheme(catalog, catalog.default);
    if (fallback) return fallback;
  }
  return BASELINE_THEME;
}

export function resolveManufacturerTheme(
  catalog: ThemeCatalog | null,
  manufacturer: string | null | undefined,
): ThemePalette | null {
  if (catalog === null || typeof manufacturer !== "string") return null;
  const key = normalizeAlias(manufacturer);
  if (!key) return null;
  const aliases = buildManufacturerAliasMap(catalog);
  const targetId = aliases.get(key);
  if (targetId === undefined) return null;
  return findTheme(catalog, targetId) ?? null;
}

export function resolveActiveTheme(
  catalog: ThemeCatalog | null,
  settings: ThemeSettings,
  manufacturer: string | null | undefined,
): ThemePalette {
  const specified = resolveSpecifiedTheme(catalog, settings.specifiedThemeId);
  if (settings.mode === "specified" || catalog === null) return specified;
  return resolveManufacturerTheme(catalog, manufacturer) ?? specified;
}

export function extractManufacturer(state: unknown): string | null {
  if (!isPlainObject(state)) return null;
  const vehicle = state.vehicle;
  if (!isPlainObject(vehicle)) return null;
  const manufacturer = vehicle.manufacturer;
  return typeof manufacturer === "string" && manufacturer ? manufacturer : null;
}
