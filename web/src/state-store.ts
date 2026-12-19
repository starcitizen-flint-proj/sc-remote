import {
  type JsonObject,
  type JsonValue,
  type SnapshotMessage,
  type SnapshotRequestMessage,
  type SnapshotRequestReason,
  isPlainObject,
} from "./contracts";

export type RejectionReason =
  | "invalid_message"
  | "unsupported_schema_version"
  | "no_snapshot"
  | "connection_mismatch"
  | "version_mismatch";

export interface ApplyResult {
  applied: boolean;
  reason?: RejectionReason;
  needs_snapshot: boolean;
}

class InvalidChangeError extends Error {}

function cloneJson<T extends JsonValue>(value: T): T {
  return structuredClone(value);
}

function isClearMarker(value: JsonObject): boolean {
  const keys = Object.keys(value);
  return keys.length === 1 && keys[0] === "$clear";
}

function assertValidChange(value: unknown): asserts value is JsonValue {
  if (Array.isArray(value)) {
    return;
  }
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    if (typeof value === "number" && !Number.isFinite(value)) {
      throw new InvalidChangeError("数字必须有限");
    }
    return;
  }
  if (!isPlainObject(value)) {
    throw new InvalidChangeError("变更节点必须是对象、标量或数组");
  }
  const keys = Object.keys(value);
  if (keys.length === 0) {
    throw new InvalidChangeError("变更对象不能为空");
  }
  if (keys.some((key) => key.startsWith("$"))) {
    if (!isClearMarker(value) || value.$clear !== true) {
      throw new InvalidChangeError("$ 前缀只允许作为独立清除标记");
    }
    return;
  }
  for (const key of keys) {
    assertValidChange(value[key]);
  }
}

function assertValidChanges(changes: JsonObject): void {
  const keys = Object.keys(changes);
  if (keys.length === 0 || keys.some((key) => key.startsWith("$"))) {
    throw new InvalidChangeError("changes 必须是非空对象且键不能以 $ 开头");
  }
  for (const key of keys) {
    assertValidChange(changes[key]);
  }
}

function applyChangeNode(target: JsonObject, key: string, node: unknown): void {
  if (isPlainObject(node) && isClearMarker(node)) {
    delete target[key];
    return;
  }
  if (isPlainObject(node)) {
    let child = target[key];
    if (!isPlainObject(child)) {
      child = {};
      target[key] = child;
    }
    applyChanges(child, node);
    return;
  }
  target[key] = cloneJson(node as JsonValue);
}

function applyChanges(target: JsonObject, changes: JsonObject): void {
  for (const [key, node] of Object.entries(changes)) {
    applyChangeNode(target, key, node);
  }
}

function schemaVersionOf(message: unknown): unknown {
  return isPlainObject(message) ? message.schema_version : undefined;
}

/**
 * 浏览器规范化状态消费者：只应用与当前基准匹配的快照/增量。
 * 连接变化、版本不连续或消息不合法时不修改状态，并标记需要重新请求快照。
 */
export class NormalizedStateStore {
  private _state: JsonObject | null = null;
  private _connectionId: string | null = null;
  private _version: number | null = null;
  private _needsSnapshot = true;

  get state(): JsonObject | null {
    return this._state === null ? null : cloneJson(this._state);
  }

  get connectionId(): string | null {
    return this._connectionId;
  }

  get version(): number | null {
    return this._version;
  }

  get needsSnapshot(): boolean {
    return this._needsSnapshot;
  }

  apply(message: unknown): ApplyResult {
    if (schemaVersionOf(message) !== 1) {
      this._needsSnapshot = true;
      return {
        applied: false,
        reason: "unsupported_schema_version",
        needs_snapshot: true,
      };
    }
    if (!isPlainObject(message)) {
      this._needsSnapshot = true;
      return { applied: false, reason: "invalid_message", needs_snapshot: true };
    }
    if (message.type === "snapshot") {
      return this.applySnapshot(message);
    }
    if (message.type === "delta") {
      return this.applyDelta(message);
    }
    return { applied: false, reason: "invalid_message", needs_snapshot: this._needsSnapshot };
  }

  buildSnapshotRequest(
    requestId: string,
    reason: SnapshotRequestReason,
  ): SnapshotRequestMessage {
    this._needsSnapshot = true;
    return {
      schema_version: 1,
      type: "snapshot.request",
      request_id: requestId,
      reason,
    };
  }

  clear(): void {
    this._state = null;
    this._connectionId = null;
    this._version = null;
    this._needsSnapshot = true;
  }

  private applySnapshot(message: JsonObject): ApplyResult {
    const candidate = message as unknown as SnapshotMessage;
    if (
      typeof candidate.game_connection_id !== "string" ||
      !Number.isInteger(candidate.state_version) ||
      candidate.state_version < 1 ||
      typeof candidate.sent_at !== "string" ||
      !isPlainObject(candidate.state)
    ) {
      this._needsSnapshot = true;
      return { applied: false, reason: "invalid_message", needs_snapshot: true };
    }
    try {
      this._state = cloneJson(candidate.state);
    } catch {
      this._needsSnapshot = true;
      return { applied: false, reason: "invalid_message", needs_snapshot: true };
    }
    this._connectionId = candidate.game_connection_id;
    this._version = candidate.state_version;
    this._needsSnapshot = false;
    return { applied: true, needs_snapshot: false };
  }

  private applyDelta(message: JsonObject): ApplyResult {
    if (this._state === null || this._version === null || this._connectionId === null) {
      this._needsSnapshot = true;
      return { applied: false, reason: "no_snapshot", needs_snapshot: true };
    }
    const connectionId = message.game_connection_id;
    const baseVersion = message.base_version;
    const stateVersion = message.state_version;
    const changes = message.changes;
    if (
      typeof connectionId !== "string" ||
      !Number.isInteger(baseVersion) ||
      !Number.isInteger(stateVersion) ||
      typeof message.sent_at !== "string" ||
      !isPlainObject(changes)
    ) {
      this._needsSnapshot = true;
      return { applied: false, reason: "invalid_message", needs_snapshot: true };
    }
    if (connectionId !== this._connectionId) {
      this._needsSnapshot = true;
      return { applied: false, reason: "connection_mismatch", needs_snapshot: true };
    }
    if (baseVersion !== this._version || stateVersion !== baseVersion + 1) {
      this._needsSnapshot = true;
      return { applied: false, reason: "version_mismatch", needs_snapshot: true };
    }
    try {
      assertValidChanges(changes);
      const next = cloneJson(this._state);
      applyChanges(next, changes);
      this._state = next;
      this._version = stateVersion;
      this._needsSnapshot = false;
      return { applied: true, needs_snapshot: false };
    } catch (error) {
      if (error instanceof InvalidChangeError) {
        this._needsSnapshot = true;
        return { applied: false, reason: "invalid_message", needs_snapshot: true };
      }
      throw error;
    }
  }
}
