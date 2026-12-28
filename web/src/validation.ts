import Ajv2020 from "ajv/dist/2020.js";

import schema from "../../contracts/v2/messages.schema.json";
import { type DeltaMessage, type JsonObject, type SnapshotMessage, isPlainObject } from "./contracts";

const ajv = new Ajv2020({ strict: true, ownProperties: true });

ajv.addFormat("date-time", (value: string) => {
  const ms = Date.parse(value);
  return Number.isFinite(ms) && !value.startsWith("0000-") && new Date(ms).toISOString() === value;
});

function inRange(value: string, signed: boolean): boolean {
  if (!/^-?[0-9]{1,20}$/.test(value)) return false;
  const n = BigInt(value);
  return n === (signed ? BigInt.asIntN(64, n) : BigInt.asUintN(64, n));
}

ajv.addFormat("uint64-decimal", (value: string) => inRange(value, false));
ajv.addFormat("int64-decimal", (value: string) => inRange(value, true));

const matchesSchema = ajv.compile<JsonObject>(schema);

// 高频状态消息直接使用已编译的对应分支，避免每帧遍历整个 oneOf。
function branch<T>(name: keyof typeof schema.$defs) {
  return ajv.compile<T>({ $ref: `${schema.$id}#/$defs/${name}` });
}

export const isSnapshot = branch<SnapshotMessage>("snapshot");
export const matchesDeltaSchema = branch<DeltaMessage>("delta");
export const isNormalizedState = branch<JsonObject>("normalizedState");
export const isGameEvents = branch<JsonObject>("gameEvents");

export function isContractMessage(value: unknown): value is JsonObject {
  if (!matchesSchema(value)) return false;
  if (value.type === "delta") {
    return typeof value.base_version === "number" && value.state_version === value.base_version + 1;
  }
  const session = value.session;
  if (!isPlainObject(session)) return true;
  return typeof session.issued_at === "string" && typeof session.expires_at === "string" &&
    session.expires_at > session.issued_at;
}
