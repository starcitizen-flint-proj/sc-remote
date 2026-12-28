import { onBeforeUnmount, ref, watch, type Ref } from "vue";

export type ActionFeedbackResult = "success" | "error" | "unknown" | null | undefined;
export type UnavailableReason = "permission" | "connection" | "state";

export const UNAVAILABLE_MESSAGE: Readonly<Record<UnavailableReason, string>> = {
  permission: "需要控制权限",
  connection: "遥测连接未建立",
  state: "当前状态不可操作",
};

export function unavailableMessage(reason: UnavailableReason | undefined): string {
  return UNAVAILABLE_MESSAGE[reason ?? "state"];
}

/** 动作结果图标反馈：50ms 淡入 + 100ms 静态 + 50ms 淡出（总计 200ms）。 */
export function useActionResultFeedback(result: () => ActionFeedbackResult) {
  const shown = ref<"success" | "error" | "unknown" | null>(null);
  let timer: ReturnType<typeof setTimeout> | null = null;

  const clearTimer = (): void => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  };

  watch(
    result,
    (value) => {
      clearTimer();
      if (value === null || value === undefined) {
        shown.value = null;
        return;
      }
      shown.value = value;
      timer = setTimeout(() => {
        shown.value = null;
        timer = null;
      }, 200);
    },
    { immediate: true },
  );

  onBeforeUnmount(clearTimer);

  return shown;
}

export function resultIconName(result: Exclude<ActionFeedbackResult, null | undefined>): string {
  if (result === "success") return "check";
  if (result === "error") return "x";
  return "question-mark";
}

/** 稳定的 requestAnimationFrame 驱动，供 state 动效使用。 */
export function rafTick(callback: (now: number) => void): number {
  if (typeof requestAnimationFrame === "function") return requestAnimationFrame(callback);
  return window.setTimeout(() => callback(performance.now()), 16);
}

export function cancelRafTick(handle: number): void {
  if (typeof cancelAnimationFrame === "function") cancelAnimationFrame(handle);
  else window.clearTimeout(handle);
}
