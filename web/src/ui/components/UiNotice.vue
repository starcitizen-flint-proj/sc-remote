<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue";

import {
  cancelRafTick,
  rafTick,
  unavailableMessage,
  type UnavailableReason,
} from "../buttonFeedback";
import UiIcon from "../icons/UiIcon.vue";
import { uiToneCssValue, type UiTone } from "../tokens";

export type NoticeScene = "rate_limit" | "result_unknown" | "send_failed" | "unavailable";

/**
 * 界面级弹框（UI_STYLE 3.3）：
 * 限流 / 未知结果 / 发送失败 / 不可用提示四类场景；5s 自动关闭，点击关闭图标提前关闭，
 * 仅对 opacity 做 120ms 淡入淡出。
 */
const props = withDefaults(
  defineProps<{
    scene: NoticeScene;
    /** 仅 unavailable 场景可覆盖固定原因文案。 */
    text?: string;
    /** unavailable 场景的固定原因类型。 */
    reason?: UnavailableReason;
  }>(),
  {
    text: undefined,
    reason: undefined,
  },
);

const emit = defineEmits<{
  close: [];
}>();

const SINGLE_LINE: Readonly<Record<NoticeScene, { tone: UiTone; icon: string; text: string }>> = {
  rate_limit: { tone: "Moderate", icon: "triangle-exclamation-point", text: "操作过于频繁，请稍后再试" },
  result_unknown: { tone: "Critical", icon: "question-mark", text: "操作结果未知，请确认后再试" },
  send_failed: { tone: "Critical", icon: "x", text: "操作发送失败，请重试" },
  unavailable: { tone: "Moderate", icon: "ban", text: "当前状态不可操作" },
};

const config = computed(() => SINGLE_LINE[props.scene]);
const resolvedText = computed(() => {
  if (props.scene === "unavailable") {
    if (props.text !== undefined) return props.text;
    if (props.reason !== undefined) return unavailableMessage(props.reason);
  }
  return config.value.text;
});

const visible = ref(false);
const closing = ref(false);
let enterRaf = 0;
let closeTimer: ReturnType<typeof setTimeout> | null = null;
let fadeTimer: ReturnType<typeof setTimeout> | null = null;

const rootStyle = computed<Record<string, string>>(() => {
  const tone = uiToneCssValue(config.value.tone);
  const bg = "var(--sc-background, #080808)";
  return {
    "--ui-notice-theme": tone,
    "--ui-notice-text": uiToneCssValue("Bright"),
    "--ui-notice-bg": `color-mix(in srgb, ${tone} 20%, ${bg} 80%)`,
    "--ui-notice-progress": `color-mix(in srgb, ${tone} 30%, ${bg} 70%)`,
    "--ui-notice-border": `color-mix(in srgb, ${tone} 50%, ${bg} 50%)`,
    "--ui-notice-close": `color-mix(in srgb, ${tone} 50%, ${bg} 50%)`,
  };
});

function requestClose(): void {
  if (closing.value) return;
  closing.value = true;
  visible.value = false;
  if (closeTimer !== null) {
    clearTimeout(closeTimer);
    closeTimer = null;
  }
  fadeTimer = setTimeout(() => {
    fadeTimer = null;
    emit("close");
  }, 120);
}

onMounted(() => {
  enterRaf = rafTick(() => {
    enterRaf = 0;
    if (!closing.value) visible.value = true;
  });
  closeTimer = setTimeout(() => {
    closeTimer = null;
    requestClose();
  }, 5000);
});

onBeforeUnmount(() => {
  if (enterRaf !== 0) cancelRafTick(enterRaf);
  if (closeTimer !== null) clearTimeout(closeTimer);
  if (fadeTimer !== null) clearTimeout(fadeTimer);
});
</script>

<template>
  <div
    class="ui-notice"
    :class="{ 'ui-notice--visible': visible, 'ui-notice--closing': closing }"
    :style="rootStyle"
    :data-scene="scene"
    role="alert"
  >
    <span class="ui-notice__progress" aria-hidden="true" />
    <span class="ui-notice__icon" aria-hidden="true">
      <UiIcon :name="config.icon" :size="16" />
    </span>
    <span class="ui-notice__text">{{ resolvedText }}</span>
    <button
      type="button"
      class="ui-notice__close"
      aria-label="关闭"
      @click="requestClose"
    >
      <UiIcon name="x" :size="16" />
    </button>
  </div>
</template>

<style scoped>
.ui-notice {
  position: relative;
  box-sizing: border-box;
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 300px;
  padding: 10px 12px;
  border: 1px solid var(--ui-notice-border);
  background: var(--ui-notice-bg);
  color: var(--ui-notice-text);
  overflow: hidden;
  opacity: 0;
  transition: opacity 120ms ease-out;
  pointer-events: none;
}

.ui-notice--visible {
  opacity: 1;
  pointer-events: auto;
}

.ui-notice--closing {
  pointer-events: none;
}

.ui-notice__progress {
  position: absolute;
  inset: 0;
  z-index: 0;
  background: var(--ui-notice-progress);
  transform-origin: right center;
  animation: ui-notice-countdown 5s linear forwards;
  pointer-events: none;
}

@keyframes ui-notice-countdown {
  from {
    transform: scaleX(1);
  }
  to {
    transform: scaleX(0);
  }
}

.ui-notice__icon {
  position: relative;
  z-index: 1;
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 16px;
  color: var(--ui-notice-theme);
}

.ui-notice__text {
  position: relative;
  z-index: 1;
  flex: 1 1 auto;
  min-width: 0;
  color: var(--ui-notice-text);
  font-size: 16px;
  font-weight: 700;
  line-height: 1.2;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.ui-notice__close {
  position: relative;
  z-index: 1;
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 16px;
  margin: 0;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--ui-notice-close);
  cursor: pointer;
}
</style>
