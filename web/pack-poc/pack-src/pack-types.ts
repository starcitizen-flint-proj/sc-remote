import type { Component } from "vue";

export interface PocPackSettings {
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
  readonly tone: string;
  readonly lampColor: string | null;
  readonly showBackground: boolean;
  readonly outerBorder: boolean;
}

export type ConfirmPhase = "idle" | "confirming" | "sending" | "cooldown";

export interface ConfirmEventHandlers {
  onClick?: (event: MouseEvent) => void;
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
  /** 宿主生成的原生事件处理器；包里只负责绑到单个交互根元素，不决定发送时机。 */
  readonly events: Readonly<ConfirmEventHandlers>;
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
  readonly icons: {
    load(name: string): Promise<Component>;
  };
}

declare global {
  // 宿主 Vue 导出与宿主工具共用的运行时对象（P0 原型全局名）。
  // eslint-disable-next-line no-var
  var __SC_REMOTE_UI_PACK_RUNTIME__: Record<string, unknown> & {
    readonly __scRemoteUiPack: HostRuntime;
  };
}

export function hostRuntime(): HostRuntime {
  return globalThis.__SC_REMOTE_UI_PACK_RUNTIME__.__scRemoteUiPack;
}
