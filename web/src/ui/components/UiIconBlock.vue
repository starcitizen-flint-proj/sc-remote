<script setup lang="ts">
import { computed, ref } from "vue";

import UiIcon from "../icons/UiIcon.vue";
import { BUTTON_TIER_MAIN_FONT, resolveButtonTier } from "../sizing";
import {
  UI_OUTER_BORDER_COLOR,
  UI_SURFACE_BACKGROUND,
  uiToneCssValue,
  type UiTone,
} from "../tokens";
import { useElementHeight } from "../useElementHeight";

/**
 * 通用静态组件 icon（UI_STYLE 3.11）：
 * Lucide 图标居中显示，按实际高度套用按钮七档尺寸；缺失或非法图标名回退 circle。
 */
const props = withDefaults(
  defineProps<{
    icon?: string;
    color?: UiTone;
    showBackground?: boolean;
    outerBorder?: boolean;
  }>(),
  {
    icon: "circle",
    color: "Bright",
    showBackground: true,
    outerBorder: false,
  },
);

const root = ref<HTMLElement | null>(null);
const height = useElementHeight(root);
const tier = computed(() => resolveButtonTier(height.value));
const iconSize = computed(() => BUTTON_TIER_MAIN_FONT[tier.value]);

const rootStyle = computed<Record<string, string>>(() => ({
  "--ui-icon-color": uiToneCssValue(props.color),
  "--ui-icon-surface": UI_SURFACE_BACKGROUND,
  "--ui-icon-border": UI_OUTER_BORDER_COLOR,
}));
</script>

<template>
  <div
    ref="root"
    class="ui-icon-block"
    :class="[
      `ui-icon-block--${tier}`,
      {
        'ui-icon-block--no-bg': !showBackground,
        'ui-icon-block--outer-border': outerBorder,
      },
    ]"
    :style="rootStyle"
    :data-tier="tier"
  >
    <div class="ui-icon-block__inner">
      <UiIcon :name="icon" :size="iconSize" />
    </div>
  </div>
</template>

<style scoped>
.ui-icon-block {
  position: relative;
  box-sizing: border-box;
  display: block;
  width: 100%;
  height: 100%;
  min-width: 0;
  padding: 3px;
  flex: none;
  color: var(--ui-icon-color);
  user-select: none;
}

.ui-icon-block--outer-border {
  border: 1px solid var(--ui-icon-border);
}

.ui-icon-block__inner {
  box-sizing: border-box;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  overflow: hidden;
  background: var(--ui-icon-surface);
}

.ui-icon-block--no-bg .ui-icon-block__inner {
  background: transparent;
}

.ui-icon-block__inner :deep(.ui-icon) {
  color: var(--ui-icon-color);
}
</style>
