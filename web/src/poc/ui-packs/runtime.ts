import * as Vue from "vue";
import type { Component } from "vue";

import { loadLucideIcon } from "../../ui/icons/lucideLoader";
import type { PackRegistration } from "./protocol";

export const PACK_RUNTIME_GLOBAL = "__SC_REMOTE_UI_PACK_RUNTIME__";
export const PACK_API_VERSION = 1;

type RegistrationReceiver = (payload: unknown) => void;

let receiver: RegistrationReceiver | null = null;

export function setRegistrationReceiver(next: RegistrationReceiver | null): void {
  receiver = next;
}

/** 宿主暴露给外部包的窄入口：完整 Vue 运行时命名空间 + 注册回调 + 图标工具。 */
export function installPackRuntime(): void {
  if (PACK_RUNTIME_GLOBAL in globalThis) return;
  const bridge = {
    apiVersion: PACK_API_VERSION,
    register(payload: unknown): void {
      // 迟到或超时后的注册没有活动接收器时静默忽略，不能污染当前视图或抛未处理异常。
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

export function runtimeNamespace(): Record<string, unknown> {
  return (globalThis as unknown as Record<string, Record<string, unknown>>)[PACK_RUNTIME_GLOBAL] ?? {};
}

export type { PackRegistration };
