import type {
  InputFeedbackResult,
  SwitchState,
  UnavailableReason,
} from "../api/types";

export type InputKind = "tap" | "hold" | "timed_hold" | "confirm" | "switch";

export interface InputContext {
  readonly kind: InputKind;
  readonly editing: boolean;
  readonly disabledReason: UnavailableReason | null;
  readonly actionName: string | null;
  readonly switchOnAction: string | null;
  readonly switchOffAction: string | null;
  readonly switchState: SwitchState;
  /** timed_hold 固定时长，已夹取到 1..10000。 */
  readonly holdMs: number;
  /** confirm 窗口，已夹取到 1..10000。 */
  readonly confirmWindowMs: number;
  /** tap/confirm 在实时规格 holdable=true 时的固定 50ms。 */
  readonly fixedHoldMs: number | undefined;
}

export interface SendRequest {
  readonly kind: InputKind;
  readonly actionName: string;
  readonly holdMs?: number;
  readonly direction?: "on" | "off";
}

export type SendDecision = { readonly ok: true } | { readonly ok: false; readonly failed?: boolean };

export interface InputControllerSnapshot {
  readonly kind: InputKind;
  readonly sending: boolean;
  readonly result: InputFeedbackResult;
  readonly holding: boolean;
  readonly running: boolean;
  readonly fadeBack: boolean;
  readonly armed: boolean;
  readonly locking: boolean;
  readonly endFade: boolean;
  readonly progress: number;
}

export interface InputControllerOptions {
  readonly now?: () => number;
  readonly onSend: (request: SendRequest) => SendDecision;
  readonly onUnavailable: (reason: UnavailableReason) => void;
  readonly onChange?: () => void;
}

const RESULT_FEEDBACK_MS = 200;
const LOCK_FADE_MS = 160;
const TICK_MS = 16;

function clampDuration(raw: unknown, fallback: number): number {
  if (typeof raw !== "number" || !Number.isFinite(raw)) return fallback;
  return Math.min(10000, Math.max(1, Math.round(raw)));
}

export function normalizeHoldMs(raw: unknown): number {
  return clampDuration(raw, 1000);
}

export function normalizeConfirmWindowMs(raw: unknown): number {
  return clampDuration(raw, 3000);
}

/**
 * 输入组件宿主状态机：手势状态、确认窗口、冷却与结果反馈计时全部在此，
 * 视图只消费快照并通过宿主事件处理器上报。
 */
export class InputController {
  private ctx: InputContext;
  private readonly options: InputControllerOptions;
  private disposed = false;

  private sending = false;
  private result: InputFeedbackResult = null;
  private holding = false;
  private running = false;
  private fadeBack = false;
  private armed = false;
  private locking = false;
  private endFade = false;
  private progress = 0;

  private pressPointerId: number | null = null;
  private pressStartedAt = 0;
  private windowUpHandler: ((event: PointerEvent) => void) | null = null;
  private windowCancelHandler: ((event: PointerEvent) => void) | null = null;

  private confirmDeadline = 0;
  private confirmDurationMs = 3000;
  private confirmDeadlineTimer: ReturnType<typeof setTimeout> | null = null;
  private confirmTicker: ReturnType<typeof setInterval> | null = null;
  private lockTimer: ReturnType<typeof setTimeout> | null = null;

  private cooldownDeadlineTimer: ReturnType<typeof setTimeout> | null = null;
  private cooldownTicker: ReturnType<typeof setInterval> | null = null;
  private fadeTimer: ReturnType<typeof setTimeout> | null = null;

  private resultTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(options: InputControllerOptions, context: InputContext) {
    this.options = options;
    this.ctx = context;
  }

  private now(): number {
    return this.options.now?.() ?? performance.now();
  }

  private emit(): void {
    if (this.disposed) return;
    this.options.onChange?.();
  }

  snapshot(): InputControllerSnapshot {
    return {
      kind: this.ctx.kind,
      sending: this.sending,
      result: this.result,
      holding: this.holding,
      running: this.running,
      fadeBack: this.fadeBack,
      armed: this.armed,
      locking: this.locking,
      endFade: this.endFade,
      progress: this.progress,
    };
  }

  updateContext(next: InputContext): void {
    if (this.disposed) return;
    const previous = this.ctx;
    this.ctx = next;
    const blockedNow = next.disabledReason !== null && previous.disabledReason === null;
    const editingStarted = next.editing && !previous.editing;
    const targetChanged =
      next.actionName !== previous.actionName ||
      next.switchOnAction !== previous.switchOnAction ||
      next.switchOffAction !== previous.switchOffAction ||
      next.holdMs !== previous.holdMs ||
      next.confirmWindowMs !== previous.confirmWindowMs;
    if (blockedNow || editingStarted || targetChanged) {
      this.cancelPendingGesture(true);
    }
  }

  /** 取消未完成的按压或确认；fade=false 用于视图丢失/卸载等无视图清理。 */
  cancelPendingGesture(fade = true): void {
    let changed = false;
    if (this.holding) {
      this.holding = false;
      this.releasePressCapture();
      changed = true;
    }
    if (this.armed) {
      this.cancelConfirm(fade);
      changed = true;
    }
    if (changed) this.emit();
  }

  /** 仅取消交互手势；已发出的请求与进行中的冷却由宿主保持。 */
  viewLost(): void {
    if (this.disposed) return;
    this.cancelPendingGesture(false);
  }

  click(): void {
    if (this.disposed || this.ctx.editing) return;
    switch (this.ctx.kind) {
      case "tap":
        this.handleTapClick();
        break;
      case "hold":
        this.handleHoldClick();
        break;
      case "timed_hold":
        this.handleTimedHoldClick();
        break;
      case "confirm":
        this.handleConfirmClick();
        break;
      case "switch":
        this.handleSwitchClick();
        break;
    }
  }

  pointerDown(pointerId = 0, button = 0): void {
    if (this.disposed || this.ctx.editing) return;
    if (this.ctx.kind === "hold") {
      this.startHold(pointerId, button);
    } else if (this.ctx.kind === "timed_hold") {
      this.startTimedHold();
    }
  }

  cancelPress(): void {
    if (this.disposed) return;
    if (!this.holding) return;
    this.holding = false;
    this.releasePressCapture();
    this.emit();
  }

  pointerUp(pointerId?: number): void {
    if (this.disposed || !this.holding) return;
    if (pointerId !== undefined && this.pressPointerId !== null && pointerId !== this.pressPointerId) {
      return;
    }
    const elapsed = Math.round(this.now() - this.pressStartedAt);
    const holdMs = Math.min(10000, Math.max(1, elapsed));
    this.holding = false;
    this.releasePressCapture();
    this.emit();
    if (this.ctx.editing || this.ctx.disabledReason !== null || this.sending) return;
    const actionName = this.ctx.actionName;
    if (actionName === null) return;
    this.send({ kind: "hold", actionName, holdMs });
  }

  finishRequest(outcome: "ok" | "result_unknown" | "rate_limited" | "failed" | "rejected"): void {
    if (this.disposed) return;
    this.sending = false;
    if (this.ctx.kind !== "switch") {
      const mapped: InputFeedbackResult =
        outcome === "ok" ? "success" : outcome === "result_unknown" ? "unknown" : "error";
      this.setResult(mapped);
    }
    this.emit();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.clearConfirmTimers();
    this.clearLockTimer();
    this.clearCooldownTimers();
    this.clearFadeTimer();
    this.clearResultTimer();
    this.releasePressCapture();
    this.holding = false;
    this.armed = false;
    this.running = false;
    this.fadeBack = false;
    this.locking = false;
    this.endFade = false;
    this.progress = 0;
    this.sending = false;
    this.result = null;
  }

  // ---- tap ----

  private handleTapClick(): void {
    if (this.ctx.disabledReason !== null) {
      this.options.onUnavailable(this.ctx.disabledReason);
      return;
    }
    if (this.sending) return;
    const actionName = this.ctx.actionName;
    if (actionName === null) return;
    this.send({
      kind: "tap",
      actionName,
      ...(this.ctx.fixedHoldMs !== undefined ? { holdMs: this.ctx.fixedHoldMs } : {}),
    });
  }

  // ---- hold ----

  private startHold(pointerId: number, button: number): void {
    if (this.ctx.disabledReason !== null) return;
    if (this.sending || this.holding) return;
    if (button !== 0) return;
    this.holding = true;
    this.pressPointerId = pointerId;
    this.pressStartedAt = this.now();
    this.attachWindowRelease();
    this.emit();
  }

  private handleHoldClick(): void {
    if (this.ctx.disabledReason !== null) {
      this.options.onUnavailable(this.ctx.disabledReason);
    }
  }

  private attachWindowRelease(): void {
    if (typeof window === "undefined") return;
    this.windowUpHandler = (event: PointerEvent) => {
      if (!event.isTrusted) return;
      this.pointerUp(event.pointerId);
    };
    this.windowCancelHandler = (event: PointerEvent) => {
      if (!event.isTrusted) return;
      if (this.pressPointerId !== null && event.pointerId !== this.pressPointerId) return;
      this.cancelPress();
    };
    window.addEventListener("pointerup", this.windowUpHandler);
    window.addEventListener("pointercancel", this.windowCancelHandler);
  }

  private releasePressCapture(): void {
    if (typeof window !== "undefined") {
      if (this.windowUpHandler !== null) {
        window.removeEventListener("pointerup", this.windowUpHandler);
      }
      if (this.windowCancelHandler !== null) {
        window.removeEventListener("pointercancel", this.windowCancelHandler);
      }
    }
    this.windowUpHandler = null;
    this.windowCancelHandler = null;
    this.pressPointerId = null;
  }

  // ---- timed_hold ----

  private startTimedHold(): void {
    if (this.ctx.disabledReason !== null) return;
    if (this.running) return;
    if (this.fadeBack) {
      this.clearFadeTimer();
      this.fadeBack = false;
    }
    const actionName = this.ctx.actionName;
    if (actionName === null) return;
    const holdMs = this.ctx.holdMs;
    const accepted = this.send({ kind: "timed_hold", actionName, holdMs });
    if (!accepted) return;
    this.startCooldown(holdMs);
    this.emit();
  }

  private handleTimedHoldClick(): void {
    if (this.ctx.disabledReason !== null && !this.running && !this.fadeBack) {
      this.options.onUnavailable(this.ctx.disabledReason);
    }
  }

  private startCooldown(durationMs: number): void {
    this.clearCooldownTimers();
    this.clearFadeTimer();
    this.running = true;
    this.fadeBack = false;
    this.progress = 0;
    const startedAt = this.now();
    const duration = Math.max(1, durationMs);
    this.cooldownDeadlineTimer = setTimeout(() => {
      this.cooldownDeadlineTimer = null;
      if (this.running) this.finishCooldown();
    }, duration);
    this.cooldownTicker = setInterval(() => {
      if (!this.running) return;
      const elapsed = this.now() - startedAt;
      const ratio = Math.min(1, Math.max(0, elapsed / duration));
      this.progress = ratio * 100;
      if (ratio >= 1) {
        this.finishCooldown();
        return;
      }
      this.emit();
    }, TICK_MS);
  }

  private finishCooldown(): void {
    if (!this.running) return;
    this.running = false;
    this.fadeBack = true;
    this.progress = 100;
    this.clearCooldownTimers();
    this.clearFadeTimer();
    this.fadeTimer = setTimeout(() => {
      this.fadeTimer = null;
      if (this.disposed) return;
      this.fadeBack = false;
      this.progress = 0;
      this.emit();
    }, LOCK_FADE_MS);
    this.emit();
  }

  // ---- confirm ----

  private handleConfirmClick(): void {
    if (this.ctx.disabledReason !== null) {
      if (this.armed) {
        this.cancelConfirm(true);
      } else if (!this.locking) {
        this.options.onUnavailable(this.ctx.disabledReason);
      }
      return;
    }
    if (this.locking) return;
    if (this.armed) {
      if (this.now() >= this.confirmDeadline) {
        this.expireConfirm();
        return;
      }
      this.armed = false;
      this.clearConfirmTimers();
      this.progress = 100;
      this.beginLockFade("confirm");
      const actionName = this.ctx.actionName;
      if (actionName !== null) {
        this.send({
          kind: "confirm",
          actionName,
          ...(this.ctx.fixedHoldMs !== undefined ? { holdMs: this.ctx.fixedHoldMs } : {}),
        });
      }
      this.emit();
      return;
    }
    this.armConfirm();
  }

  private armConfirm(): void {
    this.clearConfirmTimers();
    this.clearLockTimer();
    this.armed = true;
    this.locking = false;
    this.fadeBack = false;
    this.endFade = false;
    const windowMs = this.ctx.confirmWindowMs;
    this.confirmDurationMs = windowMs;
    this.confirmDeadline = this.now() + windowMs;
    this.progress = 100;
    const deadline = this.confirmDeadline;
    this.confirmDeadlineTimer = setTimeout(() => {
      this.confirmDeadlineTimer = null;
      if (this.armed && this.now() >= deadline) this.expireConfirm();
    }, windowMs);
    this.confirmTicker = setInterval(() => {
      if (!this.armed) return;
      const remaining = deadline - this.now();
      if (remaining <= 0) {
        this.expireConfirm();
        return;
      }
      this.progress = (remaining / this.confirmDurationMs) * 100;
      this.emit();
    }, TICK_MS);
    this.emit();
  }

  private expireConfirm(): void {
    if (!this.armed) return;
    this.armed = false;
    this.clearConfirmTimers();
    this.progress = 0;
    this.beginLockFade("cancel");
    this.emit();
  }

  private cancelConfirm(fade: boolean): void {
    if (!this.armed) return;
    this.armed = false;
    this.clearConfirmTimers();
    this.progress = 0;
    if (fade) {
      this.beginLockFade("cancel");
    } else {
      this.clearLockTimer();
      this.locking = false;
      this.fadeBack = false;
      this.endFade = false;
    }
  }

  private beginLockFade(mode: "confirm" | "cancel"): void {
    this.clearLockTimer();
    this.locking = true;
    this.fadeBack = mode === "confirm";
    this.endFade = mode === "cancel";
    this.progress = mode === "confirm" ? 100 : 0;
    this.lockTimer = setTimeout(() => {
      this.lockTimer = null;
      if (this.disposed) return;
      this.locking = false;
      this.fadeBack = false;
      this.endFade = false;
      this.progress = 0;
      this.emit();
    }, LOCK_FADE_MS);
  }

  // ---- switch ----

  private handleSwitchClick(): void {
    if (this.ctx.switchState === "opening" || this.ctx.switchState === "closing") return;
    if (this.ctx.disabledReason !== null) {
      this.options.onUnavailable(this.ctx.disabledReason);
      return;
    }
    if (this.sending) return;
    const direction = this.ctx.switchState === "on" ? "off" : "on";
    const actionName =
      direction === "on" ? this.ctx.switchOnAction : this.ctx.switchOffAction;
    if (actionName === null) return;
    this.send({ kind: "switch", actionName, direction });
  }

  // ---- shared send/result ----

  private send(request: SendRequest): boolean {
    this.clearResultTimer();
    this.result = null;
    this.sending = true;
    this.emit();
    const decision = this.options.onSend(request);
    if (decision.ok) return true;
    this.sending = false;
    if (decision.failed === true) {
      this.setResult("error");
    }
    this.emit();
    return false;
  }

  private setResult(result: Exclude<InputFeedbackResult, null>): void {
    this.clearResultTimer();
    this.result = result;
    this.resultTimer = setTimeout(() => {
      this.resultTimer = null;
      if (this.disposed) return;
      this.result = null;
      this.emit();
    }, RESULT_FEEDBACK_MS);
  }

  private clearResultTimer(): void {
    if (this.resultTimer !== null) {
      clearTimeout(this.resultTimer);
      this.resultTimer = null;
    }
  }

  private clearConfirmTimers(): void {
    if (this.confirmDeadlineTimer !== null) {
      clearTimeout(this.confirmDeadlineTimer);
      this.confirmDeadlineTimer = null;
    }
    if (this.confirmTicker !== null) {
      clearInterval(this.confirmTicker);
      this.confirmTicker = null;
    }
  }

  private clearLockTimer(): void {
    if (this.lockTimer !== null) {
      clearTimeout(this.lockTimer);
      this.lockTimer = null;
    }
  }

  private clearCooldownTimers(): void {
    if (this.cooldownDeadlineTimer !== null) {
      clearTimeout(this.cooldownDeadlineTimer);
      this.cooldownDeadlineTimer = null;
    }
    if (this.cooldownTicker !== null) {
      clearInterval(this.cooldownTicker);
      this.cooldownTicker = null;
    }
  }

  private clearFadeTimer(): void {
    if (this.fadeTimer !== null) {
      clearTimeout(this.fadeTimer);
      this.fadeTimer = null;
    }
  }
}
