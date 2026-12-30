import type { TraceSample } from "../api/types";

/**
 * 宿主 trace 采样器：只在状态更新时记录一次，保留窗口内样本；
 * 视图只接收只读快照，不自行维护历史。
 */
export class TraceSampler {
  private readonly history: TraceSample[] = [];

  record(value: number | null, stale: boolean, now: number, windowSeconds: number): void {
    this.prune(now, windowSeconds);
    if (value === null || stale) return;
    this.history.push({ value, timestamp: now });
  }

  snapshot(now: number, windowSeconds: number): readonly TraceSample[] {
    this.prune(now, windowSeconds);
    return this.history.slice();
  }

  clear(): void {
    this.history.length = 0;
  }

  private prune(now: number, windowSeconds: number): void {
    const cutoff = now - windowSeconds * 1000;
    while (this.history.length > 0 && (this.history[0]?.timestamp ?? Infinity) < cutoff) {
      this.history.shift();
    }
  }
}
