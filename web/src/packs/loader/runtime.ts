import * as Vue from "vue";
import type { Component } from "vue";

import { loadLucideIcon } from "../../ui/icons/lucideLoader";

export const PACK_RUNTIME_GLOBAL = "__SC_REMOTE_UI_PACK_RUNTIME__";
export const PACK_API_VERSION = 1;

type RegistrationReceiver = (payload: unknown) => void;
let receiver: RegistrationReceiver | null = null;

export function setRegistrationReceiver(next: RegistrationReceiver | null): void {
  receiver = next;
}

export function installPackRuntime(): void {
  if (PACK_RUNTIME_GLOBAL in globalThis) return;
  const bridge = {
    apiVersion: PACK_API_VERSION,
    register(payload: unknown): void {
      // 没有进行中的加载时静默忽略迟到/重复注册，不污染当前视图或抛未处理异常。
      if (receiver !== null) receiver(payload);
    },
    icons: {
      load(name: string): Promise<Component> {
        return loadLucideIcon(name);
      },
    },
  };
  const runtime = Object.assign(Object.create(null) as Record<string, unknown>, Vue, {
    __scRemoteUiPack: bridge,
  });
  Object.defineProperty(globalThis, PACK_RUNTIME_GLOBAL, {
    value: Object.freeze(runtime),
    configurable: false,
    writable: false,
  });
}

export function hostVueVersion(): string {
  return Vue.version;
}
