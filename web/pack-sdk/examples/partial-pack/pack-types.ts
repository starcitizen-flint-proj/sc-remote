import type { Component } from "vue";

export interface PartialPackSettings {
  readonly glow: number;
  readonly accent: string;
  readonly flipSpeed: number;
  readonly scanlines: boolean;
  readonly font: "poc" | "system";
}

export interface ValueFlipModel {
  readonly label: string;
  readonly unit: string;
  readonly valueText: string;
  readonly valid: boolean;
  readonly stale: boolean;
  readonly lampColor: string | null;
  readonly showBackground: boolean;
  readonly outerBorder: boolean;
}

export interface ConfirmEventHandlers {
  readonly onClick?: (event: MouseEvent) => void;
}

export type InputFeedbackResult = "success" | "error" | "unknown" | null;

export interface ConfirmViewModel {
  readonly label: string;
  readonly icon: string;
  readonly color: string;
  readonly orientation: "auto" | "horizontal" | "vertical";
  readonly outerBorder: boolean;
  readonly disabled: boolean;
  readonly disabledReason: "permission" | "connection" | "state" | null;
  readonly sending: boolean;
  readonly result: InputFeedbackResult;
  readonly armed: boolean;
  readonly locking: boolean;
  readonly fadeBack: boolean;
  readonly endFade: boolean;
  readonly progress: number;
  readonly events: ConfirmEventHandlers;
}

export interface PackRegistration {
  readonly id: string;
  readonly version: string;
  readonly api_version: number;
  readonly components: Readonly<Record<string, Component>>;
}

interface HostRuntime {
  readonly apiVersion: number;
  register(pack: PackRegistration): void;
  readonly icons: { load(name: string): Promise<Component> };
}

declare global {
  // eslint-disable-next-line no-var
  var __SC_REMOTE_UI_PACK_RUNTIME__: Record<string, unknown> & {
    readonly h: typeof import("vue").h;
    readonly __scRemoteUiPack: HostRuntime;
  };
}

export function hostRuntime(): HostRuntime {
  return globalThis.__SC_REMOTE_UI_PACK_RUNTIME__.__scRemoteUiPack;
}
