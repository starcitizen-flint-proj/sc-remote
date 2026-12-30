import type { Component } from "vue";

export type PackSettingValue = boolean | number | string;

export interface UiPackCatalogEntry {
  readonly source: "external";
  readonly id: string;
  readonly name: string;
  readonly version: string;
  readonly api_version: number;
  readonly vue: string;
  readonly components: readonly string[];
  readonly revision: string;
}

export interface UiPackCatalog {
  readonly default: string;
  readonly packs: readonly UiPackCatalogEntry[];
}

export interface ResolvedPackManifest {
  readonly id: string;
  readonly revision: string;
  readonly api_version: number;
  readonly name: string;
  readonly version: string;
  readonly vue: string;
  readonly components: readonly string[];
  readonly entry: string;
  readonly styles: readonly string[];
  readonly assets: Readonly<Record<string, string>>;
  readonly settings: Readonly<Record<string, PackSettingValue>>;
}

export interface PackRegistration {
  readonly id: string;
  readonly version: string;
  readonly api_version: number;
  readonly components: Record<string, Component>;
}

export interface LoadedPack {
  readonly manifest: ResolvedPackManifest;
  readonly components: Record<string, Component>;
  dispose(): void;
}

export type PackLoadStage =
  | "manifest"
  | "manifest_validation"
  | "style"
  | "script"
  | "registration"
  | "runtime";

export class PackLoadError extends Error {
  readonly stage: PackLoadStage;
  readonly code: string;
  readonly packId: string;
  readonly revision?: string;

  constructor(stage: PackLoadStage, code: string, packId: string, revision?: string) {
    // 只保留结构化原因码与包标识，不携带未处理的脚本异常文本。
    super(`${stage}:${code}`);
    this.name = "PackLoadError";
    this.stage = stage;
    this.code = code;
    this.packId = packId;
    this.revision = revision;
  }
}

export interface PackSelection {
  readonly source: "builtin" | "external";
  readonly id: string;
}

export const BUILTIN_SELECTION: PackSelection = Object.freeze({
  source: "builtin",
  id: "default",
});
