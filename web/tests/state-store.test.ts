import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import type { DeltaMessage, JsonObject, SnapshotMessage } from "../src/contracts";
import { NormalizedStateStore } from "../src/state-store";

interface Phase0Expected {
  schema_version: number;
  messages: Array<SnapshotMessage | DeltaMessage>;
  final_state: JsonObject;
}

function loadPhase0Expected(): Phase0Expected {
  const url = new URL("../../contracts/v1/examples/phase0-expected.json", import.meta.url);
  return JSON.parse(readFileSync(url, "utf-8")) as Phase0Expected;
}

describe("NormalizedStateStore", () => {
  it("消费规范化的 Phase 0 消息流并得到与 Python 侧一致的终态", () => {
    const fixture = loadPhase0Expected();
    const store = new NormalizedStateStore();
    expect(fixture.messages.length).toBeGreaterThan(2);

    for (const message of fixture.messages) {
      const result = store.apply(message);
      expect(result.applied).toBe(true);
      expect(result.needs_snapshot).toBe(false);
    }

    expect(store.connectionId).toBe("conn-phase0-2");
    expect(store.version).toBe(1);
    expect(store.state).toEqual(fixture.final_state);
  });

  it("按版本顺序应用增量：重复帧、STALE、显式清除与旧连接替换", () => {
    const fixture = loadPhase0Expected();
    const store = new NormalizedStateStore();
    const [snapshot, d2, d3, d4, d5, snapshot2] = fixture.messages;
    expect(snapshot).toBeDefined();
    expect(d2).toBeDefined();
    expect(d3).toBeDefined();
    expect(d4).toBeDefined();
    expect(d5).toBeDefined();
    expect(snapshot2).toBeDefined();

    if (!snapshot || !d2 || !d3 || !d4 || !d5 || !snapshot2) return;

    expect(store.apply(snapshot).applied).toBe(true);
    const firstState = store.state;
    if (firstState === null) throw new Error("snapshot 应建立状态");
    expect(firstState.vehicle).toBeDefined();

    expect(store.apply(d2).applied).toBe(true);
    expect(store.version).toBe(2);
    const instruments = (
      (store.state?.vehicle as JsonObject).flight as JsonObject
    ).instruments as JsonObject;
    expect(instruments.quantum_fuel).toBeUndefined();
    expect(instruments.speed).toBe(155.2);

    expect(store.apply(d3).applied).toBe(true);
    expect((store.state?.frame as JsonObject).duplicate).toBe(true);
    expect((store.state?.frame as JsonObject).stale).toBe(false);

    expect(store.apply(d4).applied).toBe(true);
    expect((store.state?.frame as JsonObject).stale).toBe(true);

    expect(store.apply(d5).applied).toBe(true);
    expect(store.version).toBe(5);
    expect(store.state?.vehicle).toBeUndefined();
    expect(store.state?.actor).toBeUndefined();
    expect((store.state?.game as JsonObject).game_mode).toBeUndefined();

    expect(store.apply(snapshot2).applied).toBe(true);
    expect(store.connectionId).toBe("conn-phase0-2");
    expect(store.version).toBe(1);
  });

  it("版本不连续时拒绝增量、保持状态并生成快照请求", () => {
    const fixture = loadPhase0Expected();
    const store = new NormalizedStateStore();
    const [snapshot, d2, d3] = fixture.messages;
    if (!snapshot || !d2 || !d3) throw new Error("样本缺少消息");

    expect(store.apply(snapshot).applied).toBe(true);
    const before = store.state;

    const rejected = store.apply(d3);
    expect(rejected).toEqual({
      applied: false,
      reason: "version_mismatch",
      needs_snapshot: true,
    });
    expect(store.needsSnapshot).toBe(true);
    expect(store.state).toEqual(before);
    expect(store.version).toBe(1);
    expect(store.apply(d2).applied).toBe(false);

    const request = store.buildSnapshotRequest("req-snap-0001", "version_mismatch");
    expect(request).toEqual({
      schema_version: 1,
      type: "snapshot.request",
      request_id: "req-snap-0001",
      reason: "version_mismatch",
    });
    expect(store.apply({ ...snapshot, state: {} }).applied).toBe(false);
    expect(store.apply(d2).needs_snapshot).toBe(true);
    expect(store.state).toEqual(before);
    expect(store.version).toBe(1);
    expect(store.apply(snapshot).applied).toBe(true);
    expect(store.apply(d2).applied).toBe(true);
    expect(store.version).toBe(2);
  });

  it("未知消息类型暂停增量，直到合法快照到达", () => {
    const [snapshot, d2] = loadPhase0Expected().messages;
    if (!snapshot || !d2) throw new Error("样本缺少消息");
    const store = new NormalizedStateStore();
    store.apply(snapshot);
    expect(store.apply({ schema_version: 1, type: "unknown.message" }).needs_snapshot).toBe(true);
    expect(store.apply(d2).applied).toBe(false);
    expect(store.version).toBe(1);
    store.apply(snapshot);
    expect(store.apply(d2).applied).toBe(true);
  });

  it("连接变化时拒绝旧连接的增量", () => {
    const fixture = loadPhase0Expected();
    const store = new NormalizedStateStore();
    const [snapshot, d2] = fixture.messages;
    if (!snapshot || !d2 || d2.type !== "delta") throw new Error("样本缺少增量");
    store.apply(snapshot);

    const foreignDelta: DeltaMessage = {
      ...d2,
      game_connection_id: "conn-other",
    };
    const result = store.apply(foreignDelta);
    expect(result.reason).toBe("connection_mismatch");
    expect(result.needs_snapshot).toBe(true);
    expect(store.version).toBe(1);
  });

  it("未收到快照前拒绝增量", () => {
    const fixture = loadPhase0Expected();
    const store = new NormalizedStateStore();
    const delta = fixture.messages.find((message) => message.type === "delta");
    if (!delta) throw new Error("样本缺少增量");
    const result = store.apply(delta);
    expect(result.reason).toBe("no_snapshot");
    expect(store.state).toBeNull();
  });

  it("未知契约版本与非法变更不会污染本地状态", () => {
    const fixture = loadPhase0Expected();
    const store = new NormalizedStateStore();
    const [snapshot] = fixture.messages;
    if (!snapshot) throw new Error("样本缺少快照");
    store.apply(snapshot);
    const before = store.state;

    expect(store.apply({ ...snapshot, schema_version: 2 }).reason).toBe(
      "unsupported_schema_version",
    );

    const invalidChanges: JsonObject[] = [
      {},
      { $clear: true },
      { frame: null },
      { frame: {} },
      { frame: { $clear: false } },
      { frame: { $clear: true, extra: 1 } },
      { frame: { nested: { $bad: true } } },
    ];
    for (const changes of invalidChanges) {
      store.apply(snapshot);
      const delta: DeltaMessage = {
        schema_version: 1,
        type: "delta",
        game_connection_id: "conn-phase0-1",
        base_version: 1,
        state_version: 2,
        sent_at: "2026-12-20T00:00:00.050Z",
        changes,
      };
      const result = store.apply(delta);
      expect(result).toEqual({
        applied: false,
        reason: "invalid_message",
        needs_snapshot: true,
      });
      expect(store.state).toEqual(before);
      expect(store.version).toBe(1);
    }
  });
});
