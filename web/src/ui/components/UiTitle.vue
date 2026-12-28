<script setup lang="ts">
import { computed, ref } from "vue";

import { resolveTitleTier, TITLE_TIERS } from "../sizing";
import {
  UI_OUTER_BORDER_COLOR,
  UI_SURFACE_BACKGROUND,
  uiToneCssValue,
  type UiTone,
} from "../tokens";
import { useElementHeight } from "../useElementHeight";

/**
 * 通用显示组件 title（UI_STYLE 3.9）：
 * 单行静态标题，支持左 / 中 / 右对齐；主文本与 1px 分界线同色，分界线自动填充未显示文字区域。
 */
const props = withDefaults(
  defineProps<{
    text: string;
    align?: "left" | "center" | "right";
    color?: UiTone;
    /** 组件背景开关（UI_STYLE 3.1.2）；关闭后直接露出页面背景。 */
    showBackground?: boolean;
    /** 可选 1px 外边框，默认不显示（UI_STYLE 3.1.2）。 */
    outerBorder?: boolean;
  }>(),
  {
    align: "left",
    color: "Bright",
    showBackground: true,
    outerBorder: false,
  },
);

const root = ref<HTMLElement | null>(null);
const height = useElementHeight(root);
const tier = computed(() => resolveTitleTier(height.value));
const tokens = computed(() => TITLE_TIERS[tier.value]);

const rootStyle = computed<Record<string, string>>(() => ({
  "--ui-title-color": uiToneCssValue(props.color),
  "--ui-title-fs": `${tokens.value.fontSize}px`,
  "--ui-title-pad": `${tokens.value.paddingX}px`,
  "--ui-title-gap": `${tokens.value.lineGap}px`,
  "--ui-title-surface": UI_SURFACE_BACKGROUND,
  "--ui-title-border": UI_OUTER_BORDER_COLOR,
}));
</script>

<template>
  <div
    ref="root"
    class="ui-title"
    :class="[
      `ui-title--${tier}`,
      `ui-title--${align}`,
      {
        'ui-title--no-bg': !showBackground,
        'ui-title--outer-border': outerBorder,
      },
    ]"
    :style="rootStyle"
    :data-tier="tier"
    :data-align="align"
  >
    <div class="ui-title__inner">
      <span v-if="align === 'center'" class="ui-title__line" aria-hidden="true" />
      <span class="ui-title__text">{{ text }}</span>
      <span v-if="align !== 'center'" class="ui-title__line" aria-hidden="true" />
      <span v-if="align === 'center'" class="ui-title__line" aria-hidden="true" />
    </div>
  </div>
</template>

<style scoped>
.ui-title {
  position: relative;
  box-sizing: border-box;
  display: block;
  width: 100%;
  height: 100%;
  min-width: 0;
  padding: 3px;
  flex: none;
  color: var(--ui-title-color);
  user-select: none;
}

.ui-title--outer-border {
  border: 1px solid var(--ui-title-border);
}

.ui-title__inner {
  box-sizing: border-box;
  display: flex;
  align-items: center;
  gap: var(--ui-title-gap);
  width: 100%;
  height: 100%;
  min-width: 0;
  padding: 0 var(--ui-title-pad);
  overflow: hidden;
  background: var(--ui-title-surface);
}

.ui-title--no-bg .ui-title__inner {
  background: transparent;
}

.ui-title--right .ui-title__inner {
  flex-direction: row-reverse;
}

.ui-title__text {
  flex: 0 1 auto;
  min-width: 0;
  overflow: hidden;
  color: inherit;
  font-size: var(--ui-title-fs);
  font-weight: 700;
  line-height: 1.05;
  white-space: nowrap;
  text-overflow: ellipsis;
  /* line-height 1.05 小于字体自然行高：用 padding 给 g/j/y 等下伸部留出墨迹空间，
     再用负 margin 抵消，保持既定行高与居中位置不变，避免 overflow:hidden 裁掉字形底部。 */
  padding-block: 0.16em;
  margin-block: -0.16em;
}

.ui-title__line {
  flex: 1 1 0;
  min-width: 0;
  height: 1px;
  background: currentColor;
}
</style>
