import type { Component } from "vue";

import type { PackSettingValue } from "../api/pack";
import type { ComponentKey } from "../api/types";
import { DEFAULT_VIEWS } from "../default";
import { ViewResolver, type ResolvedView, type ViewLayer } from "./resolver";

const BUILTIN_LAYER: ViewLayer = { name: "builtin:default", views: DEFAULT_VIEWS };
let externalLayer: ViewLayer | null = null;
let currentResolver = new ViewResolver([BUILTIN_LAYER]);
const builtinResolver = new ViewResolver([BUILTIN_LAYER]);
let activeSettings: Readonly<Record<string, PackSettingValue>> = Object.freeze({});
let activeAssets: Readonly<Record<string, string>> = Object.freeze({});

export interface ActiveExternalOptions {
  readonly id: string;
  readonly version: string;
  readonly settings?: Readonly<Record<string, PackSettingValue>>;
  readonly assets?: Readonly<Record<string, string>>;
}

/** 产品入口同时最多激活一个外部包；层顺序固定为 外部包 → 静态内置。 */
export function setActiveExternalViews(
  views: Partial<Record<ComponentKey, Component>> | null,
  options: ActiveExternalOptions | null = null,
): void {
  if (views === null || options === null) {
    externalLayer = null;
    activeSettings = Object.freeze({});
    activeAssets = Object.freeze({});
    currentResolver = new ViewResolver([BUILTIN_LAYER]);
    return;
  }
  externalLayer = {
    name: `external:${options.id}`,
    views,
    scope: `${options.id}@${options.version}`,
  };
  activeSettings = Object.freeze({ ...(options.settings ?? {}) });
  activeAssets = Object.freeze({ ...(options.assets ?? {}) });
  currentResolver = new ViewResolver([externalLayer, BUILTIN_LAYER]);
}

export function resolveActiveView(key: ComponentKey): ResolvedView | null {
  return currentResolver.resolve(key);
}

export function activeExternalResources(): {
  settings: Readonly<Record<string, PackSettingValue>>;
  assets: Readonly<Record<string, string>>;
} {
  return { settings: activeSettings, assets: activeAssets };
}

export function resolveBuiltinView(key: ComponentKey): ResolvedView | null {
  return builtinResolver.resolve(key);
}

export function hasActiveExternalLayer(): boolean {
  return externalLayer !== null;
}
