import { nextTick, onBeforeUnmount, onMounted, ref, watch, type Ref } from "vue";

export type ProgressHeightMode = "normal" | "compact" | "hide-unit" | "hide-label";

const MODES: readonly ProgressHeightMode[] = ["normal", "compact", "hide-unit", "hide-label"];

export interface ProgressHeightFitOptions {
  root: Ref<HTMLElement | null>;
  inner: Ref<HTMLElement | null>;
  head: Ref<HTMLElement | null>;
  track: Ref<HTMLElement | null>;
  deps: () => readonly unknown[];
}

/**
 * progress_bar / progress_segmented 高度兜底（UI_STYLE 3.5.1）：
 * 宽度不足触发三行排版而高度不够时，依次压缩间距与上下内边距 → 隐藏单位 → 隐藏说明文本，
 * 每一步重新判断，保证数值与进度条本体可见。
 */
export function useProgressHeightFit(options: ProgressHeightFitOptions) {
  const heightMode = ref<ProgressHeightMode>("normal");
  let observer: ResizeObserver | null = null;
  let generation = 0;

  const fits = (): boolean => {
    const inner = options.inner.value;
    const head = options.head.value;
    const track = options.track.value;
    if (!inner || !head || !track || inner.clientHeight <= 0) return true;
    const style = getComputedStyle(inner);
    const padTop = Number.parseFloat(style.paddingTop) || 0;
    const padBottom = Number.parseFloat(style.paddingBottom) || 0;
    const gap = Number.parseFloat(style.rowGap) || 0;
    const required = head.offsetHeight + track.offsetHeight + gap + padTop + padBottom;
    return required <= inner.clientHeight + 0.5;
  };

  const reflow = async (): Promise<void> => {
    const current = ++generation;
    for (const mode of MODES) {
      heightMode.value = mode;
      await nextTick();
      if (current !== generation) return;
      if (fits()) return;
    }
  };

  onMounted(() => {
    const el = options.root.value;
    if (el !== null && typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(() => void reflow());
      observer.observe(el);
    }
    void reflow();
    if (typeof document !== "undefined" && "fonts" in document) {
      void document.fonts.ready.then(() => void reflow());
    }
  });

  onBeforeUnmount(() => {
    observer?.disconnect();
    observer = null;
  });

  watch(options.deps, () => void reflow());

  return { heightMode };
}
