import type { InputEventHandlers } from "../api/types";
import type { InputController, InputKind } from "./inputController";

/**
 * 宿主事件适配：只有绑定到交互根元素且为可信用户事件的输入才交给控制器；
 * 处理器集合只暴露该组件类型需要的最小原生事件。
 */
export function buildInputEvents(
  controller: InputController,
  kind: InputKind,
  requireTrusted = true,
): InputEventHandlers {
  const trusted = (event: Event, action: () => void): void => {
    if (requireTrusted && !event.isTrusted) return;
    action();
  };
  const onClick = (event: MouseEvent): void =>
    trusted(event, () => {
      if (kind === "timed_hold") event.preventDefault();
      controller.click();
    });
  if (kind === "tap" || kind === "confirm" || kind === "switch") {
    return { onClick };
  }
  if (kind === "timed_hold") {
    return {
      onClick,
      onPointerdown: (event: PointerEvent) =>
        trusted(event, () => controller.pointerDown(event.pointerId, event.button)),
    };
  }
  return {
    onClick,
    onPointerdown: (event: PointerEvent) =>
      trusted(event, () => controller.pointerDown(event.pointerId, event.button)),
    onPointerleave: (event: PointerEvent) => trusted(event, () => controller.cancelPress()),
    onPointercancel: (event: PointerEvent) => trusted(event, () => controller.cancelPress()),
    onBlur: (event: FocusEvent) => trusted(event, () => controller.cancelPress()),
  };
}
