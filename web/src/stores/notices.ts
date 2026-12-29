import { defineStore } from "pinia";
import { ref } from "vue";

import type { NoticeScene, UnavailableReason } from "../ui";

export interface NoticeInput {
  scene: NoticeScene;
  text?: string;
  reason?: UnavailableReason;
}

export interface NoticeItem extends NoticeInput {
  id: number;
}

export const NOTICE_QUEUE_LIMIT = 10;
const SCENES: readonly NoticeScene[] = [
  "rate_limit",
  "result_unknown",
  "send_failed",
  "unavailable",
];
const REASONS: readonly UnavailableReason[] = ["permission", "connection", "state"];

function normalizeInput(input: NoticeInput): NoticeInput {
  const src = input as unknown as Record<string, unknown>;
  const scene = SCENES.includes(src.scene as NoticeScene)
    ? (src.scene as NoticeScene)
    : "send_failed";
  const normalized: NoticeInput = { scene };
  if (typeof src.text === "string") normalized.text = src.text;
  if (REASONS.includes(src.reason as UnavailableReason)) {
    normalized.reason = src.reason as UnavailableReason;
  }
  return normalized;
}

function keyOf(item: NoticeInput): string {
  return `${item.scene}|${item.reason ?? ""}|${item.text ?? ""}`;
}

/** 全局界面级提示队列：同一时刻只显示一条，其余按到达顺序排队；相同提示去重。 */
export const useNoticeStore = defineStore("notices", () => {
  const current = ref<NoticeItem | null>(null);
  const pending = ref<NoticeItem[]>([]);
  let nextId = 1;

  function isDuplicate(input: NoticeInput): boolean {
    const key = keyOf(input);
    if (current.value !== null && keyOf(current.value) === key) return true;
    return pending.value.some((item) => keyOf(item) === key);
  }

  function push(input: NoticeInput): void {
    const normalized = normalizeInput(input);
    if (isDuplicate(normalized)) return;
    const item: NoticeItem = { ...normalized, id: nextId };
    nextId += 1;
    if (current.value === null) {
      current.value = item;
      return;
    }
    pending.value.push(item);
    if (pending.value.length > NOTICE_QUEUE_LIMIT) pending.value.shift();
  }

  function dismiss(id?: number): void {
    if (id !== undefined && current.value !== null && current.value.id !== id) {
      const index = pending.value.findIndex((item) => item.id === id);
      if (index >= 0) pending.value.splice(index, 1);
      return;
    }
    current.value = pending.value.shift() ?? null;
  }

  function reset(): void {
    current.value = null;
    pending.value = [];
  }

  return { current, pending, push, dismiss, reset };
});
