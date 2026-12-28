import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

import cases from "../../tests/fixtures/v2-message-cases.json";
import type { JsonObject } from "../src/contracts";
import { NormalizedStateStore } from "../src/state-store";
import { isContractMessage } from "../src/validation";

const examples = new URL("../../contracts/v2/examples/", import.meta.url);

function example(name: string): JsonObject {
  return JSON.parse(readFileSync(new URL(name, examples), "utf8")) as JsonObject;
}

describe("v2 共享契约", () => {
  const files = readdirSync(examples).filter(
    (name) => name.endsWith(".json") && name !== "phase0-expected.json",
  );
  it.each(files)("接受消息样例 %s", (name) => {
    expect(isContractMessage(example(name))).toBe(true);
  });

  it.each(cases)("共享用例 %# $example", ({ example: name, fields, valid }) => {
    const message = { ...example(`${name}.json`), ...fields };
    expect(isContractMessage(message)).toBe(valid);
    if (name !== "delta" && name !== "snapshot") return;

    const store = new NormalizedStateStore();
    const baseline = example("snapshot.json");
    expect(store.apply(baseline).applied).toBe(true);
    const result = store.apply(message);
    expect(result.applied).toBe(valid);
    expect(result.needs_snapshot).toBe(!valid);
    if (valid) {
      expect(isContractMessage({ ...baseline, state: store.state })).toBe(true);
    } else {
      expect(store.state).toEqual(baseline.state);
      expect(store.version).toBe(baseline.state_version);
      expect(store.connectionId).toBe(baseline.game_connection_id);
    }
  });

  it.each([NaN, Infinity, -Infinity])("拒绝非有限数 %s", (health) => {
    const message = { ...example("delta.json"), changes: { vehicle: { health } } };
    expect(isContractMessage(message)).toBe(false);
  });
});
