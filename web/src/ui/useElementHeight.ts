import { onBeforeUnmount, onMounted, ref, type Ref } from "vue";

/** 观测组件实际高度（px），用于运行时按高度判档。 */
export function useElementHeight(target: Ref<HTMLElement | null>) {
  const height = ref(0);
  let observer: ResizeObserver | null = null;

  const measure = (): void => {
    const el = target.value;
    if (el === null) {
      height.value = 0;
      return;
    }
    // 使用包含 padding / 外边框的布局高度判档；contentRect 会把 3px 外沿扣掉。
    const rect = el.getBoundingClientRect();
    height.value = el.offsetHeight > 0 ? el.offsetHeight : rect.height;
  };

  onMounted(() => {
    measure();
    const el = target.value;
    if (el !== null && typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(() => measure());
      observer.observe(el);
    }
  });

  onBeforeUnmount(() => {
    observer?.disconnect();
    observer = null;
  });

  return height;
}
