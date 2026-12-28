import { parseThemeCatalog } from "../themes/catalog";
import type { ThemeCatalog } from "../themes/types";
import { ApiError } from "./pairing";

async function errorFromResponse(response: Response): Promise<ApiError> {
  let code = "http_error";
  let message = `请求失败（HTTP ${response.status}）`;
  try {
    const body: unknown = await response.json();
    if (typeof body === "object" && body !== null && !Array.isArray(body)) {
      const record = body as Record<string, unknown>;
      if (typeof record.code === "string") code = record.code;
      if (typeof record.message === "string" && record.message) message = record.message;
    }
  } catch {
    // 非 JSON 错误体使用默认消息
  }
  return new ApiError(code, message, response.status);
}

export async function fetchThemeCatalog(): Promise<ThemeCatalog> {
  const response = await fetch("/api/themes", {
    method: "GET",
    credentials: "same-origin",
  });
  if (!response.ok) throw await errorFromResponse(response);
  let data: unknown;
  try {
    data = await response.json();
  } catch {
    throw new ApiError("invalid_response", "主题目录响应不是合法 JSON", 500);
  }
  try {
    return parseThemeCatalog(data);
  } catch (error) {
    throw new ApiError(
      "invalid_response",
      error instanceof Error ? error.message : "主题目录响应不符合契约",
      500,
    );
  }
}
