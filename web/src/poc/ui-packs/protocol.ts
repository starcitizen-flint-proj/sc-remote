import type { Component } from "vue";

/** P0 原型公开协议：只定义 value@1 与模拟 confirm@1 用到的视图模型。 */
export interface ValueViewModel {
  readonly label: string;
  readonly unit: string;
  readonly valueText: string;
  readonly valid: boolean;
  readonly stale: boolean;
  readonly lampColor: string | null;
  readonly showBackground: boolean;
  readonly outerBorder: boolean;
}

export type ConfirmPhase = "idle" | "confirming" | "sending" | "cooldown";

export interface ConfirmEventHandlers {
  onClick: (event: MouseEvent) => void;
}

export interface ConfirmViewModel {
  readonly label: string;
  readonly icon: string;
  readonly phase: ConfirmPhase;
  readonly progress: number;
  readonly disabled: boolean;
  readonly disabledReason: string | null;
  readonly result: "success" | "error" | "unknown" | null;
  readonly showBackground: boolean;
  readonly outerBorder: boolean;
  readonly events: ConfirmEventHandlers;
}

export type PackSettingValue = boolean | number | string;
export type PackSettings = Readonly<Record<string, PackSettingValue>>;

export interface ResolvedPackManifest {
  id: string;
  revision: string;
  api_version: number;
  name: string;
  version: string;
  vue: string;
  components: string[];
  entry: string;
  styles: string[];
  assets: Record<string, string>;
  settings: PackSettings;
}

export interface PackRegistration {
  id: string;
  version: string;
  api_version: number;
  components: Record<string, Component>;
}

export interface LoadedPack {
  manifest: ResolvedPackManifest;
  components: Record<string, Component>;
  dispose(): void;
}

export interface PackLoadDiagnostic {
  stage:
    | "manifest"
    | "manifest_validation"
    | "style"
    | "script"
    | "registration"
    | "runtime"
    | "disposed";
  code: string;
  packId: string;
  revision?: string;
  componentKey?: string;
}

export type PackLoadStage = PackLoadDiagnostic["stage"];

export class PackLoadError extends Error {
  readonly stage: PackLoadStage;
  readonly code: string;
  readonly packId: string;
  readonly revision?: string;

  constructor(stage: PackLoadStage, code: string, packId: string, revision?: string) {
    // 日志只保留结构化原因码与包标识，不携带未处理的脚本异常文本。
    super(`${stage}:${code}`);
    this.name = "PackLoadError";
    this.stage = stage;
    this.code = code;
    this.packId = packId;
    this.revision = revision;
  }
}
