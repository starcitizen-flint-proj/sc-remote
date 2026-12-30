<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";

import { mixToneCss } from "../progress";
import { UI_OUTER_BORDER_COLOR, UI_SURFACE_BACKGROUND } from "../tokens";

/**
 * 非法配置 / 未注册组件占位（UI_STYLE 3.1.4）：
 * 保留网格单元尺寸、强制外边框与组件背景，居中单行等宽 12px 文本；
 * 放不下完整文案时退化为短文案，再放不下则省略号截断。
 */
const props = withDefaults(
  defineProps<{
    kind: "unknown" | "invalid" | "error";
    /** 组件 id 或字段 / 错误标识。 */
    identifier?: string;
  }>(),
  {
    identifier: "",
  },
);

const root = ref<HTMLElement | null>(null);
const inner = ref<HTMLElement | null>(null);
const shortText = ref(false);
let observer: ResizeObserver | null = null;
let generation = 0;

const shortLabel = computed(() => {
  if (props.kind === "unknown") return "未知组件";
  if (props.kind === "error") return "组件故障";
  return "配置无效";
});
const fullText = computed(() =>
  props.identifier.length > 0 ? `${shortLabel.value}：${props.identifier}` : shortLabel.value,
);
const text = computed(() => (shortText.value ? shortLabel.value : fullText.value));

async function checkFit(): Promise<void> {
  const current = ++generation;
  shortText.value = false;
  await nextTick();
  if (current !== generation) return;
  const el = inner.value;
  if (!el || el.clientWidth <= 0) return;
  if (el.scrollWidth > el.clientWidth + 0.5) shortText.value = true;
}

onMounted(() => {
  void checkFit();
  const el = root.value;
  if (el !== null && typeof ResizeObserver !== "undefined") {
    observer = new ResizeObserver(() => void checkFit());
    observer.observe(el);
  }
});

onBeforeUnmount(() => {
  observer?.disconnect();
  observer = null;
});

watch(() => [props.kind, props.identifier] as const, () => void checkFit());

const rootStyle = computed<Record<string, string>>(() => ({
  "--ui-placeholder-bg": UI_SURFACE_BACKGROUND,
  "--ui-placeholder-border": UI_OUTER_BORDER_COLOR,
  "--ui-placeholder-text": mixToneCss("Bright", 50),
}));
</script>

<template>
  <div
    ref="root"
    class="ui-placeholder"
    :style="rootStyle"
    :data-kind="kind"
  >
    <div ref="inner" class="ui-placeholder__inner">
      <span class="ui-placeholder__text">{{ text }}</span>
    </div>
  </div>
</template>

<style scoped>
.ui-placeholder {
  position: relative;
  box-sizing: border-box;
  display: block;
  width: 100%;
  height: 100%;
  min-width: 0;
  padding: 3px;
  flex: none;
  border: 1px solid var(--ui-placeholder-border);
  user-select: none;
}

.ui-placeholder__inner {
  box-sizing: border-box;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  min-width: 0;
  padding: 0 10px;
  overflow: hidden;
  background: var(--ui-placeholder-bg);
}

.ui-placeholder__text {
  min-width: 0;
  color: var(--ui-placeholder-text);
  font-family: "JetBrains Mono", "Cascadia Mono", Consolas, monospace;
  font-size: 12px;
  line-height: 1.3;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
</style>
