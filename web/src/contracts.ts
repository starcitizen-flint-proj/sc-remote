export type JsonPrimitive = string | number | boolean | null;
export type JsonValue = JsonPrimitive | JsonValue[] | JsonObject;
export interface JsonObject {
  [key: string]: JsonValue;
}

export type Permission = "viewer" | "controller";

export interface SessionInfo {
  permission: Permission;
  state: "active" | "revoked" | "expired";
  issued_at: string;
  expires_at: string;
  reason?: "host_revoked" | "expired" | "server_restart" | "lan_disabled";
}

export interface SessionStateMessage {
  schema_version: 2;
  type: "session.state";
  session: SessionInfo;
}

export type PairResultStatus = "approved" | "rejected" | "expired" | "cancelled";

export interface PairRequestMessage {
  schema_version: 2;
  type: "pair.request";
  request_id: string;
  device_label?: string;
}

export interface PairPendingMessage {
  schema_version: 2;
  type: "pair.pending";
  request_id: string;
  pairing_id: string;
  verification_code: string;
  expires_at: string;
}

export interface PairResultMessage {
  schema_version: 2;
  type: "pair.result";
  request_id: string;
  pairing_id: string;
  status: PairResultStatus;
  permission?: Permission;
  session?: SessionInfo;
}

export interface SnapshotMessage {
  schema_version: 2;
  type: "snapshot";
  game_connection_id: string;
  state_version: number;
  sent_at: string;
  state: JsonObject;
}

export interface DeltaMessage {
  schema_version: 2;
  type: "delta";
  game_connection_id: string;
  base_version: number;
  state_version: number;
  sent_at: string;
  changes: JsonObject;
}

export type StateMessage = SnapshotMessage | DeltaMessage;

export type SnapshotRequestReason =
  | "initial"
  | "reconnect"
  | "version_mismatch"
  | "connection_changed";

export interface SnapshotRequestMessage {
  schema_version: 2;
  type: "snapshot.request";
  request_id: string;
  reason: SnapshotRequestReason;
}

export type ActionOutcome =
  | "ok"
  | "unknown_action"
  | "map_inactive"
  | "rate_limited"
  | "failed"
  | "hold_not_allowed"
  | "filtered"
  | "result_unknown"
  | "rejected";

export interface ActionCommandMessage {
  schema_version: 2;
  type: "action.command";
  request_id: string;
  action_name: string;
  hold_ms?: number;
}

export interface ErrorDetail {
  code: string;
  message: string;
}

export interface ActionResultMessage {
  schema_version: 2;
  type: "action.result";
  request_id: string;
  action_name: string;
  outcome: ActionOutcome;
  message?: string;
  error?: ErrorDetail;
}

export interface ErrorMessage {
  schema_version: 2;
  type: "error";
  request_id?: string;
  code: string;
  message: string;
}

export interface ContextChangedMessage {
  schema_version: 2;
  type: "context.changed";
  game_connection_id: string;
  state_version: number;
  context_id: string;
  previous_context_id?: string;
  priority: number;
  reason: "initial" | "entered" | "priority" | "debounced" | "restored";
  occurred_at: string;
}

export interface ActionSpec {
  action_name: string;
  category: string;
  holdable: boolean;
}

export interface ActionSpecsMessage {
  schema_version: 2;
  type: "action.specs";
  game_connection_id?: string;
  sent_at: string;
  actions: ActionSpec[];
}

export interface GameEventsMessage {
  schema_version: 2;
  type: "game.events";
  game_connection_id: string;
  state_version: number;
  occurred_at: string;
  events: JsonObject[];
}

export function isPlainObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
