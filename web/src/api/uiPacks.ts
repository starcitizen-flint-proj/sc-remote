import { isPlainObject } from "../contracts";
import type { UiPackCatalog, UiPackCatalogEntry } from "../packs/api/pack";
import { ApiError } from "./pairing";

function errorFromResponse(response: Response, body: unknown): ApiError {
  let code = "http_error";
  let message = `请求失败（HTTP ${response.status}）`;
  if (isPlainObject(body)) {
    if (typeof body.code === "string") code = body.code;
    if (typeof body.message === "string" && body.message) message = body.message;
  }
  return new ApiError(code, message, response.status);
}

function parseEntry(raw: unknown): UiPackCatalogEntry | null {
  if (!isPlainObject(raw)) return null;
  if (raw.source !== "external") return null;
  if (typeof raw.id !== "string" || typeof raw.name !== "string") return null;
  if (typeof raw.version !== "string" || typeof raw.vue !== "string") return null;
  if (typeof raw.api_version !== "number" || !Number.isInteger(raw.api_version)) return null;
  if (typeof raw.revision !== "string" || raw.revision.length === 0) return null;
  if (!Array.isArray(raw.components) || raw.components.some((item) => typeof item !== "string")) {
    return null;
  }
  return {
    source: "external",
    id: raw.id,
    name: raw.name,
    version: raw.version,
    api_version: raw.api_version,
    vue: raw.vue,
    components: raw.components as string[],
    revision: raw.revision,
  };
}

export function parseUiPackCatalog(raw: unknown): UiPackCatalog {
  if (!isPlainObject(raw)) throw new Error("外观包目录响应必须是对象");
  if (typeof raw.default !== "string" || !Array.isArray(raw.packs)) {
    throw new Error("外观包目录缺少 default/packs");
  }
  const packs: UiPackCatalogEntry[] = [];
  for (const item of raw.packs) {
    const entry = parseEntry(item);
    if (entry === null) throw new Error("外观包目录条目无效");
    packs.push(entry);
  }
  return { default: raw.default, packs };
}

export async function fetchUiPackCatalog(): Promise<UiPackCatalog> {
  const response = await fetch("/api/ui-packs", {
    method: "GET",
    credentials: "same-origin",
    cache: "no-store",
  });
  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    if (response.ok) {
      throw new ApiError("invalid_response", "外观包目录响应不是合法 JSON", 500);
    }
  }
  if (!response.ok) throw errorFromResponse(response, body);
  try {
    return parseUiPackCatalog(body);
  } catch (error) {
    throw new ApiError(
      "invalid_response",
      error instanceof Error ? error.message : "外观包目录响应不符合契约",
      500,
    );
  }
}
