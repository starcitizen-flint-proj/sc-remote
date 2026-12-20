import { type JsonValue, isPlainObject } from "../contracts";

/**
 * 按点分隔路径读取规范化状态；路径不存在时返回 undefined（表示缺失而非零值）。
 */
export function resolvePath(state: JsonValue | null | undefined, path: string): JsonValue | undefined {
  if (state === null || state === undefined) return undefined;
  let current: JsonValue = state;
  for (const segment of path.split(".")) {
    if (!isPlainObject(current) || !(segment in current)) return undefined;
    const next: JsonValue | undefined = current[segment];
    if (next === undefined) return undefined;
    current = next;
  }
  return current;
}
