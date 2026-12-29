import { defineStore } from "pinia";
import { ref } from "vue";

import { makeRequestId } from "../api/pairing";
import { type JsonObject, isPlainObject } from "../contracts";
import type {
  ActionCommandMessage,
  ActionResultMessage,
  ActionSpecsMessage,
  ContextChangedMessage,
  SessionStateMessage,
  SnapshotRequestMessage,
  SnapshotRequestReason,
} from "../contracts";
import { isContractMessage } from "../validation";
import { useActionRuntime } from "./actionRuntime";
import { useActionSpecsStore } from "./actionSpecs";
import { useContextStore } from "./context";
import { useNormalizedState } from "./normalizedState";
import { useNoticeStore } from "./notices";
import { useSessionStore } from "./session";

export interface SocketLike {
  onopen: ((event: Event) => void) | null;
  onmessage: ((event: MessageEvent) => void) | null;
  onclose: ((event: CloseEvent) => void) | null;
  onerror: ((event: Event) => void) | null;
  send(data: string): void;
  close(code?: number, reason?: string): void;
}

export type SocketFactory = (url: string) => SocketLike;
export type ConnectionStatus = "disconnected" | "connecting" | "connected";

function defaultSocketFactory(url: string): SocketLike {
  return new WebSocket(url) as unknown as SocketLike;
}

function snapshotReason(rejection: string | undefined): SnapshotRequestReason {
  if (rejection === "connection_mismatch") return "connection_changed";
  if (rejection === "version_mismatch") return "version_mismatch";
  if (rejection === "no_snapshot") return "initial";
  return "version_mismatch";
}

export const useRemoteConnection = defineStore("remote-connection", () => {
  const status = ref<ConnectionStatus>("disconnected");
  const lastError = ref<string | null>(null);
  const reconnectAttempt = ref(0);
  const sessionInvalid = ref(false);

  let socket: SocketLike | null = null;
  let isOpen = false;
  let stopped = true;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

  function clearReconnectTimer(): void {
    if (reconnectTimer !== null) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
  }

  function sendSnapshotRequest(reason: SnapshotRequestReason): SnapshotRequestMessage {
    const request: SnapshotRequestMessage = {
      schema_version: 2,
      type: "snapshot.request",
      request_id: makeRequestId("req-snap"),
      reason,
    };
    if (socket !== null && isOpen) {
      socket.send(JSON.stringify(request));
    }
    return request;
  }

  function handleMessage(raw: unknown): void {
    let message: unknown = raw;
    if (typeof raw === "string") {
      try {
        message = JSON.parse(raw) as unknown;
      } catch {
        return;
      }
    }
    if (!isPlainObject(message) || message.schema_version !== 2) return;
    const type = message.type;
    if (type === "snapshot" || type === "delta") {
      if (
        type === "snapshot" &&
        typeof message.game_connection_id === "string"
      ) {
        const specs = useActionSpecsStore();
        if (specs.loaded && specs.connectionId !== message.game_connection_id) {
          specs.reset();
        }
      }
      const normalized = useNormalizedState();
      const result = normalized.apply(message);
      if (!result.applied && result.needs_snapshot) {
        sendSnapshotRequest(snapshotReason(result.reason));
      }
      return;
    }
    if (type === "session.state") {
      const session = useSessionStore();
      session.applySessionState(message as unknown as SessionStateMessage);
      return;
    }
    if (type === "error") {
      if (typeof message.message === "string") lastError.value = message.message;
      return;
    }
    if (type === "action.result") {
      if (isContractMessage(message)) {
        useActionRuntime().handleResult(message as unknown as ActionResultMessage);
      }
      return;
    }
    if (type === "context.changed") {
      if (isContractMessage(message)) {
        useContextStore().apply(message as unknown as ContextChangedMessage);
      }
      return;
    }
    if (type === "action.specs") {
      if (isContractMessage(message)) {
        useActionSpecsStore().apply(message as unknown as ActionSpecsMessage);
      }
      return;
    }
  }

  function sendActionCommand(
    actionName: string,
    requestId: string,
    holdMs?: number,
  ): boolean {
    if (socket === null || !isOpen) return false;
    const message: ActionCommandMessage = {
      schema_version: 2,
      type: "action.command",
      request_id: requestId,
      action_name: actionName,
    };
    if (holdMs !== undefined) message.hold_ms = holdMs;
    socket.send(JSON.stringify(message));
    return true;
  }

  function scheduleReconnect(): void {
    if (stopped) return;
    const attempt = reconnectAttempt.value;
    const base = Math.min(30_000, 1_000 * 2 ** Math.min(attempt, 5));
    const jitter = 0.8 + Math.random() * 0.4;
    const delay = Math.round(base * jitter);
    reconnectAttempt.value = attempt + 1;
    clearReconnectTimer();
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      connect();
    }, delay);
  }

  function connect(factory: SocketFactory = defaultSocketFactory): void {
    useContextStore().reset();
    useActionSpecsStore().reset();
    useNoticeStore().reset();
    if (socket !== null) {
      const previous = socket;
      socket = null;
      previous.onclose = null;
      previous.onmessage = null;
      previous.onopen = null;
      previous.onerror = null;
      previous.close();
    }
    clearReconnectTimer();
    stopped = false;
    sessionInvalid.value = false;
    status.value = "connecting";
    const scheme = window.location.protocol === "https:" ? "wss" : "ws";
    const current = factory(`${scheme}://${window.location.host}/ws`);
    socket = current;
    isOpen = false;
    current.onopen = () => {
      if (socket !== current) return;
      isOpen = true;
      status.value = "connected";
      reconnectAttempt.value = 0;
      lastError.value = null;
    };
    current.onmessage = (event) => {
      if (socket !== current) return;
      handleMessage(event.data);
    };
    current.onerror = () => {
      if (socket !== current) return;
      lastError.value = "WebSocket 连接错误";
    };
    current.onclose = (event) => {
      if (socket !== current) return;
      socket = null;
      isOpen = false;
      status.value = "disconnected";
      useContextStore().reset();
      useActionSpecsStore().reset();
      if (event.code === 4401 || event.code === 4403) {
        sessionInvalid.value = true;
        stopped = true;
        useSessionStore().clear();
        return;
      }
      if (!stopped) scheduleReconnect();
    };
  }

  function disconnect(): void {
    stopped = true;
    clearReconnectTimer();
    useContextStore().reset();
    useActionSpecsStore().reset();
    useNoticeStore().reset();
    if (socket !== null) {
      const previous = socket;
      socket = null;
      isOpen = false;
      previous.onclose = null;
      previous.onmessage = null;
      previous.onopen = null;
      previous.onerror = null;
      previous.close();
    }
    status.value = "disconnected";
  }

  return {
    status,
    lastError,
    reconnectAttempt,
    sessionInvalid,
    handleMessage,
    sendActionCommand,
    sendSnapshotRequest,
    connect,
    disconnect,
  };
});
