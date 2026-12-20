import {
  type DeltaMessage,
  type JsonObject,
  type JsonValue,
  type SnapshotMessage,
  type SnapshotRequestMessage,
  type SnapshotRequestReason,
  isPlainObject,
} from "./contracts";
import { isContractMessage, isNormalizedState, isSnapshot, matchesDeltaSchema } from "./validation";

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

function cloneJson<T extends JsonValue>(value: T): T {
  return structuredClone(value);
}

// 仅在 changes 已通过字段级校验后，对状态副本执行合并。
function applyChanges(target: JsonObject, changes: JsonObject): void {
  for (const [key, node] of Object.entries(changes)) {
    if (!isPlainObject(node)) {
      target[key] = node;
    } else if (node.$clear === true) {
      delete target[key];
    } else {
      const current = target[key];
      const child = isPlainObject(current) ? current : {};
      applyChanges(child, node);
      // 清除不存在的路径时，不创建空的父对象。
      if (Object.keys(child).length > 0) target[key] = child;
    }
  }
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
    if (!isPlainObject(message)) return this.reject("invalid_message");
    if (message.schema_version !== 1) return this.reject("unsupported_schema_version");
    if (message.type === "snapshot") {
      return isSnapshot(message) ? this.applySnapshot(message) : this.reject("invalid_message");
    }
    if (message.type === "delta") {
      return matchesDeltaSchema(message) ? this.applyDelta(message) : this.reject("invalid_message");
    }
    if (!isContractMessage(message)) return this.reject("invalid_message");
    // 有效的其他消息由各自的消费者处理，不影响状态流。
    return { applied: false, reason: "invalid_message", needs_snapshot: this._needsSnapshot };
  }

  private reject(reason: RejectionReason): ApplyResult {
    this._needsSnapshot = true;
    return { applied: false, reason, needs_snapshot: true };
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

  private applySnapshot(candidate: SnapshotMessage): ApplyResult {
    try {
      this._state = cloneJson(candidate.state);
    } catch {
      return this.reject("invalid_message");
    }
    this._connectionId = candidate.game_connection_id;
    this._version = candidate.state_version;
    this._needsSnapshot = false;
    return { applied: true, needs_snapshot: false };
  }

  private applyDelta(message: DeltaMessage): ApplyResult {
    if (this._needsSnapshot || this._state === null) return this.reject("no_snapshot");
    if (message.game_connection_id !== this._connectionId) return this.reject("connection_mismatch");
    if (message.base_version !== this._version || message.state_version !== message.base_version + 1) {
      return this.reject("version_mismatch");
    }
    const next = cloneJson(this._state);
    applyChanges(next, message.changes);
    if (!isNormalizedState(next)) return this.reject("invalid_message");
    this._state = next;
    this._version = message.state_version;
    return { applied: true, needs_snapshot: false };
  }
}
