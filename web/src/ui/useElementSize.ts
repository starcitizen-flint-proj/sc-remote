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
    const el = target.value;
    if (el === null) {
      width.value = 0;
      height.value = 0;
      return;
    }
    // 判档口径是组件整体尺寸（含外沿 padding 与外边框），不能使用 contentRect：
    // 它只包含内容盒，会把内边距/边框扣掉，导致档位边界与环形几何偏小。
    // offsetWidth/offsetHeight 是布局尺寸，不受画布 CSS transform 缩放影响。
    const rect = el.getBoundingClientRect();
    width.value = el.offsetWidth > 0 ? el.offsetWidth : rect.width;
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

  return { width, height, measure };
}
