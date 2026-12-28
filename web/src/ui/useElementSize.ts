import { onBeforeUnmount, onMounted, ref, type Ref } from "vue";

export interface ElementSize {
  width: number;
  height: number;
}

/** 观测组件实际宽高（px），用于运行时按尺寸判档与方向判定。 */
export function useElementSize(target: Ref<HTMLElement | null>) {
  const width = ref(0);
  const height = ref(0);
  let observer: ResizeObserver | null = null;

  const measure = (): void => {
    const rect = target.value?.getBoundingClientRect();
    width.value = rect?.width ?? 0;
    height.value = rect?.height ?? 0;
  };

  onMounted(() => {
    measure();
    const el = target.value;
    if (el !== null && typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver((entries) => {
        const entry = entries[0];
        if (entry) {
          width.value = entry.contentRect.width;
          height.value = entry.contentRect.height;
        } else {
          measure();
        }
      });
      observer.observe(el);
    }
  });

  onBeforeUnmount(() => {
    observer?.disconnect();
    observer = null;
  });

  return { width, height, measure };
}
