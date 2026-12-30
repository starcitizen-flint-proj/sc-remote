import type { Component } from "vue";

import {
  installPackRuntime,
  PACK_API_VERSION,
  hostVueVersion,
  setRegistrationReceiver,
} from "./runtime";
import type {
  LoadedPack,
  PackLoadDiagnostic,
  PackLoadStage,
  PackRegistration,
  ResolvedPackManifest,
} from "./protocol";
import { PackLoadError } from "./protocol";

export const DEFAULT_LOAD_TIMEOUT_MS = 5000;

const PACK_ID = /^[a-z][a-z0-9-]{0,63}$/;
const SEMVER = /^\^?(\d+)\.(\d+)\.(\d+)$/;
const COMPONENT_KEY = /^[a-z][a-z0-9_]*@[1-9][0-9]*$/;

function sameOriginPath(raw: unknown, expectedPrefix: string): string | null {
  if (typeof raw !== "string" || raw.length === 0) return null;
  try {
    const resolved = new URL(raw, window.location.origin);
    if (resolved.origin !== window.location.origin) return null;
    if (!resolved.pathname.startsWith(expectedPrefix)) return null;
    return resolved.pathname;
  } catch {
    return null;
  }
}

function parseSemver(raw: string): [number, number, number] | null {
  const match = SEMVER.exec(raw.trim());
  if (match === null) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

function compareSemver(left: [number, number, number], right: [number, number, number]): number {
  for (let index = 0; index < 3; index += 1) {
    const diff = (left[index] ?? 0) - (right[index] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

/** P0 只接受 `^major.minor.patch` 或精确版本，避免悄悄扩展未测试的运行时范围。 */
export function vueVersionCompatible(declared: string, actual = hostVueVersion()): boolean {
  const requested = parseSemver(declared);
  const current = parseSemver(actual);
  if (requested === null || current === null) return false;
  if (declared.trim().startsWith("^")) {
    return (
      current[0] === requested[0] &&
      compareSemver(current, requested) >= 0 &&
      compareSemver(current, [requested[0] + 1, 0, 0]) < 0
    );
  }
  return compareSemver(current, requested) === 0;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isComponent(value: unknown): value is Component {
  if (typeof value === "function") return true;
  return isRecord(value) && !Array.isArray(value);
}

export interface ManifestValidationContext {
  packId: string;
  revision: string;
}

export function validateResolvedManifest(
  raw: unknown,
  context: ManifestValidationContext,
): ResolvedPackManifest {
  const fail = (code: string): never => {
    throw new PackLoadError("manifest_validation", code, context.packId, context.revision);
  };
  if (!isRecord(raw)) fail("manifest_not_object");
  const record = raw as Record<string, unknown>;
  if (record.id !== context.packId || record.revision !== context.revision) {
    fail("manifest_identity_mismatch");
  }
  if (!PACK_ID.test(context.packId)) fail("invalid_pack_id");
  if (record.api_version !== PACK_API_VERSION) fail("unsupported_api_version");
  if (typeof record.name !== "string" || record.name.length === 0) fail("invalid_name");
  if (typeof record.version !== "string" || parseSemver(record.version) === null) {
    fail("invalid_pack_version");
  }
  if (typeof record.vue !== "string" || !vueVersionCompatible(record.vue)) {
    fail("vue_version_incompatible");
  }
  const componentsRaw = record.components;
  if (
    !Array.isArray(componentsRaw) ||
    componentsRaw.length === 0 ||
    componentsRaw.some((item) => typeof item !== "string" || !COMPONENT_KEY.test(item)) ||
    new Set(componentsRaw).size !== componentsRaw.length
  ) {
    fail("invalid_components");
  }
  const prefix = `/api/ui-packs/${context.packId}/${context.revision}/assets/`;
  const entry = sameOriginPath(record.entry, prefix);
  if (entry === null) fail("invalid_entry_url");
  const stylesRaw = Array.isArray(record.styles) ? record.styles : [];
  if (stylesRaw.length > 1) fail("too_many_styles");
  const styles = stylesRaw.map((item) => {
    const url = sameOriginPath(item, prefix);
    if (url === null) fail("invalid_style_url");
    return url as string;
  });
  if (!isRecord(record.assets)) fail("invalid_assets");
  const assets: Record<string, string> = {};
  for (const [path, rawUrl] of Object.entries(record.assets as Record<string, unknown>)) {
    if (path.includes("..") || path.startsWith("/") || path.includes("\\")) {
      fail("invalid_asset_path");
    }
    const url = sameOriginPath(rawUrl, prefix);
    if (url === null) fail("invalid_asset_url");
    assets[path] = url as string;
  }
  if (!isRecord(record.settings)) fail("invalid_settings");
  for (const value of Object.values(record.settings as Record<string, unknown>)) {
    if (!["boolean", "number", "string"].includes(typeof value)) fail("invalid_setting_value");
    if (typeof value === "number" && !Number.isFinite(value)) fail("invalid_setting_value");
  }
  return {
    id: context.packId,
    revision: context.revision,
    api_version: PACK_API_VERSION,
    name: record.name as string,
    version: record.version as string,
    vue: record.vue as string,
    components: [...(componentsRaw as string[])],
    entry: entry as string,
    styles,
    assets,
    settings: Object.freeze({ ...(record.settings as Record<string, boolean | number | string>) }),
  };
}

export interface LoadPackOptions {
  timeoutMs?: number;
  onDiagnostic?: (diagnostic: PackLoadDiagnostic) => void;
}

interface PendingLoad {
  token: number;
  packId: string;
  revision: string;
  manifest: ResolvedPackManifest;
  received: number;
  registration: PackRegistration | null;
  error: PackLoadError | null;
  notifyRegistration: Array<() => void>;
}

let nextToken = 1;
let pending: PendingLoad | null = null;

function handleRegistration(payload: unknown): void {
  if (pending === null) return;
  const current = pending;
  try {
    processRegistration(current, payload);
  } finally {
    for (const notify of current.notifyRegistration.splice(0)) notify();
  }
}

function processRegistration(current: PendingLoad, payload: unknown): void {
  current.received += 1;
  if (current.received > 1) {
    current.error ??= new PackLoadError(
      "registration",
      "duplicate_registration",
      current.packId,
      current.revision,
    );
    return;
  }
  if (!isRecord(payload)) {
    current.error = new PackLoadError(
      "registration",
      "registration_not_object",
      current.packId,
      current.revision,
    );
    return;
  }
  if (
    payload.id !== current.manifest.id ||
    payload.version !== current.manifest.version ||
    payload.api_version !== PACK_API_VERSION
  ) {
    current.error = new PackLoadError(
      "registration",
      "identity_mismatch",
      current.packId,
      current.revision,
    );
    return;
  }
  if (!isRecord(payload.components)) {
    current.error = new PackLoadError(
      "registration",
      "components_not_object",
      current.packId,
      current.revision,
    );
    return;
  }
  const exported = payload.components as Record<string, unknown>;
  const expected = new Set(current.manifest.components);
  const actual = Object.keys(exported);
  if (actual.length !== expected.size || actual.some((key) => !expected.has(key))) {
    current.error = new PackLoadError(
      "registration",
      "component_keys_mismatch",
      current.packId,
      current.revision,
    );
    return;
  }
  for (const key of actual) {
    if (!isComponent(exported[key])) {
      current.error = new PackLoadError(
        "registration",
        `invalid_component:${key}`,
        current.packId,
        current.revision,
      );
      return;
    }
  }
  current.registration = payload as unknown as PackRegistration;
}

function createLink(href: string, token: number, packId: string): HTMLLinkElement {
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = href;
  link.dataset.scUiPackLoad = String(token);
  link.dataset.scUiPack = packId;
  return link;
}

function createScript(src: string, token: number, packId: string): HTMLScriptElement {
  const script = document.createElement("script");
  script.src = src;
  script.async = false;
  script.dataset.scUiPackLoad = String(token);
  script.dataset.scUiPack = packId;
  return script;
}

/**
 * P0 原型加载器：单包一次加载，校验同源、身份、唯一注册与 Vue 版本；
 * 任意阶段失败都清理本次样式/脚本并清空注册接收器，迟到注册不会生效。
 */
export async function loadPack(
  packId: string,
  revision: string,
  options: LoadPackOptions = {},
): Promise<LoadedPack> {
  installPackRuntime();
  if (pending !== null) {
    throw new PackLoadError("manifest", "load_already_active", packId, revision);
  }
  const timeoutMs = options.timeoutMs ?? DEFAULT_LOAD_TIMEOUT_MS;
  const token = nextToken++;
  const abort = new AbortController();
  const diagnostic = (stage: PackLoadStage, code: string): void => {
    options.onDiagnostic?.({ stage, code, packId, revision });
  };

  let stage: PackLoadStage = "manifest";
  let link: HTMLLinkElement | null = null;
  let script: HTMLScriptElement | null = null;
  let timeoutTimer: number | null = null;

  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timeoutTimer = window.setTimeout(() => {
      reject(new PackLoadError(stage, "timeout", packId, revision));
    }, timeoutMs);
  });

  const cleanup = (): void => {
    if (timeoutTimer !== null) {
      window.clearTimeout(timeoutTimer);
      timeoutTimer = null;
    }
    abort.abort();
    setRegistrationReceiver(null);
    if (pending?.token === token) pending = null;
    link?.remove();
    link = null;
    script?.remove();
    script = null;
  };

  try {
    const manifestUrl = `/api/ui-packs/${encodeURIComponent(packId)}/${encodeURIComponent(revision)}/manifest`;
    let response: Response;
    try {
      response = await Promise.race([
        fetch(manifestUrl, { signal: abort.signal, cache: "no-store" }),
        timeoutPromise,
      ]);
    } catch (error) {
      if (error instanceof PackLoadError) throw error;
      throw new PackLoadError("manifest", "manifest_request_failed", packId, revision);
    }
    if (!response.ok) {
      throw new PackLoadError("manifest", `http_${response.status}`, packId, revision);
    }
    let rawManifest: unknown;
    try {
      rawManifest = await Promise.race([response.json(), timeoutPromise]);
    } catch (error) {
      if (error instanceof PackLoadError) throw error;
      throw new PackLoadError("manifest", "manifest_not_json", packId, revision);
    }
    const manifest = validateResolvedManifest(rawManifest, { packId, revision });

    if (manifest.styles.length > 0) {
      stage = "style";
      link = createLink(manifest.styles[0] ?? "", token, packId);
      await Promise.race([
        new Promise<void>((resolve, reject) => {
          const currentLink = link as HTMLLinkElement;
          currentLink.addEventListener("load", () => resolve(), { once: true });
          currentLink.addEventListener(
            "error",
            () => reject(new PackLoadError("style", "style_load_failed", packId, revision)),
            { once: true },
          );
          document.head.appendChild(currentLink);
        }),
        timeoutPromise,
      ]);
    }

    stage = "script";
    pending = {
      token,
      packId,
      revision,
      manifest,
      received: 0,
      registration: null,
      error: null,
      notifyRegistration: [],
    };
    setRegistrationReceiver(handleRegistration);
    script = createScript(manifest.entry, token, packId);
    await Promise.race([
      new Promise<void>((resolve, reject) => {
        const currentScript = script as HTMLScriptElement;
        currentScript.addEventListener("load", () => resolve(), { once: true });
        currentScript.addEventListener(
          "error",
          () => reject(new PackLoadError("script", "script_load_failed", packId, revision)),
          { once: true },
        );
        document.head.appendChild(currentScript);
      }),
      timeoutPromise,
    ]);

    const current = pending as PendingLoad | null;
    if (current === null || current.token !== token) {
      throw new PackLoadError("registration", "registration_cancelled", packId, revision);
    }
    if (current.error !== null) throw current.error;
    if (current.received === 0) {
      stage = "registration";
      await Promise.race([
        new Promise<void>((resolve) => {
          current.notifyRegistration.push(resolve);
        }),
        timeoutPromise,
      ]);
    }
    if (current.error !== null) throw current.error;
    if (current.received !== 1 || current.registration === null) {
      throw new PackLoadError("registration", "missing_registration", packId, revision);
    }
    const loadedRegistration = current.registration;
    const keepLink = link;
    link = null;
    cleanup();

    let disposed = false;
    return {
      manifest,
      components: loadedRegistration.components,
      dispose(): void {
        if (disposed) return;
        disposed = true;
        keepLink?.remove();
        diagnostic("disposed", "disposed");
      },
    };
  } catch (error) {
    cleanup();
    if (error instanceof PackLoadError) {
      diagnostic(error.stage, error.code);
      throw error;
    }
    const wrapped = new PackLoadError("runtime", "unexpected_load_error", packId, revision);
    diagnostic(wrapped.stage, wrapped.code);
    throw wrapped;
  }
}

export type { LoadedPack, PackLoadDiagnostic };
