import { onBeforeUnmount, onMounted, ref, type Ref } from "vue";

/** 观测组件实际高度（px），用于运行时按高度判档。 */
export function useElementHeight(target: Ref<HTMLElement | null>) {
  const height = ref(0);
  let observer: ResizeObserver | null = null;

  const measure = (): void => {
    height.value = target.value?.getBoundingClientRect().height ?? 0;
  };

  onMounted(() => {
    measure();
    const el = target.value;
    if (el !== null && typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver((entries) => {
        const entry = entries[0];
        height.value = entry ? entry.contentRect.height : (el.getBoundingClientRect().height ?? 0);
      });
      observer.observe(el);
    }
  });

  onBeforeUnmount(() => {
    observer?.disconnect();
    observer = null;
  });

  return height;
}
