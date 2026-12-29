import { type JsonObject, isPlainObject } from "../contracts";
import type {
  PairPendingMessage,
  PairResultMessage,
  SessionStateMessage,
} from "../contracts";

export class ApiError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.status = status;
  }
}

export function makeRequestId(prefix = "req"): string {
  const uuid =
    typeof globalThis.crypto?.randomUUID === "function"
      ? globalThis.crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}-${uuid}`;
}

async function errorFromResponse(response: Response): Promise<ApiError> {
  let code = "http_error";
  let message = `请求失败（HTTP ${response.status}）`;
  try {
    const body: unknown = await response.json();
    if (isPlainObject(body)) {
      if (typeof body.code === "string") code = body.code;
      if (typeof body.message === "string" && body.message) message = body.message;
    }
  } catch {
    // 非 JSON 错误体使用默认消息
  }
  return new ApiError(code, message, response.status);
}

function assertMessageType<T>(data: unknown, expectedType: string): T {
  if (!isPlainObject(data) || data.schema_version !== 2 || data.type !== expectedType) {
    throw new ApiError("invalid_response", "服务端响应不符合契约", 500);
  }
  return data as unknown as T;
}

export async function fetchSession(): Promise<SessionStateMessage | null> {
  const response = await fetch("/api/session", {
    method: "GET",
    credentials: "same-origin",
  });
  if (response.status === 401) return null;
  if (!response.ok) throw await errorFromResponse(response);
  const data: unknown = await response.json();
  return assertMessageType<SessionStateMessage>(data, "session.state");
}

/** 生成用于管理入口展示的设备标签（仅平台与浏览器标识，不含会话或身份信息）。 */
export function describeDeviceLabel(): string | undefined {
  if (typeof navigator === "undefined") return undefined;
  const platform = typeof navigator.platform === "string" ? navigator.platform.trim() : "";
  const ua = typeof navigator.userAgent === "string" ? navigator.userAgent.trim() : "";
  const raw = [platform, ua].filter((part) => part.length > 0).join(" · ");
  if (raw.length === 0) return undefined;
  return raw.slice(0, 64);
}

export async function requestPairing(deviceLabel?: string): Promise<PairPendingMessage> {
  const payload: JsonObject = {
    schema_version: 2,
    type: "pair.request",
    request_id: makeRequestId("req-pair"),
  };
  if (deviceLabel) payload.device_label = deviceLabel;
  const response = await fetch("/api/pair/request", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) throw await errorFromResponse(response);
  const data: unknown = await response.json();
  return assertMessageType<PairPendingMessage>(data, "pair.pending");
}

export type PairingPollResponse =
  | { kind: "pending" }
  | { kind: "result"; message: PairResultMessage };

export async function pollPairingStatus(): Promise<PairingPollResponse> {
  const response = await fetch("/api/pair/status", {
    method: "GET",
    credentials: "same-origin",
  });
  if (response.status === 202) return { kind: "pending" };
  if (!response.ok) throw await errorFromResponse(response);
  const data: unknown = await response.json();
  return { kind: "result", message: assertMessageType<PairResultMessage>(data, "pair.result") };
}
