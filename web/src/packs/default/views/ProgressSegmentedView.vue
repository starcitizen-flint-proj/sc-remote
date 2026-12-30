<script setup lang="ts">
import { computed, ref } from "vue";

import type { ProgressSegmentedViewModel } from "../../api/types";
import { mixToneCss } from "../../../ui/progress";
import { uiToneCssValue } from "../../../ui/tokens";
import {
  PROGRESS_SEGMENTED_HEIGHT,
  resolveDisplayTier,
  VALUE_TIERS,
} from "../../../ui/sizing";
import {
  UI_OUTER_BORDER_COLOR,
  UI_SURFACE_BACKGROUND,
} from "../../../ui/tokens";
import { useElementHeight } from "../../../ui/useElementHeight";
import { useProgressHeightFit } from "../../../ui/useProgressHeightFit";

const props = defineProps<{ model: ProgressSegmentedViewModel }>();

const root = ref<HTMLElement | null>(null);
const inner = ref<HTMLElement | null>(null);
const head = ref<HTMLElement | null>(null);
const track = ref<HTMLElement | null>(null);
const height = useElementHeight(root);
const tier = computed(() => resolveDisplayTier(height.value));
const tokens = computed(() => VALUE_TIERS[tier.value]);
const trackHeight = computed(() => PROGRESS_SEGMENTED_HEIGHT[tier.value]);

const valid = computed(() => props.model.valid);
const segmentCount = computed(() => props.model.segments);
const numberText = computed(() => props.model.numberText);

const { heightMode } = useProgressHeightFit({
  root,
  inner,
  head,
  track,
  deps: () =>
    [
      props.model.label,
      props.model.unit,
      numberText.value,
      props.model.showPercentage,
      tier.value,
    ] as const,
});
const showUnit = computed(
  () =>
    props.model.valid &&
    !props.model.showPercentage &&
    props.model.unit.length > 0 &&
    heightMode.value !== "hide-unit" &&
    heightMode.value !== "hide-label",
);
const showLabel = computed(() => heightMode.value !== "hide-label");
const fitClass = computed(() =>
  heightMode.value === "normal" ? null : `ui-progress--fit-${heightMode.value}`,
);

const cells = computed(() =>
  props.model.cells.map((cell) => ({
    background: mixToneCss(cell.tone, cell.weight),
  })),
);

const rootStyle = computed<Record<string, string>>(() => ({
  "--ui-progress-fs": `${tokens.value.mainFont}px`,
  "--ui-progress-num-fs": `${tokens.value.valueFont}px`,
  "--ui-progress-label-fs": `${tokens.value.labelFont}px`,
  "--ui-progress-unit-fs": `${tokens.value.unitFont}px`,
  "--ui-progress-pad-y": `${heightMode.value === "normal" ? tokens.value.padY : 0}px`,
  "--ui-progress-pad-x": `${tokens.value.padX}px`,
  "--ui-progress-gap": `${heightMode.value === "normal" && tier.value !== "small" ? 6 : 0}px`,
  "--ui-progress-track-h": `${trackHeight.value}px`,
  "--ui-progress-segments": String(segmentCount.value),
  "--ui-progress-label": uiToneCssValue("Bright"),
  "--ui-progress-unit-color": mixToneCss("Bright", 80),
  "--ui-progress-tone": uiToneCssValue(props.model.tone),
  "--ui-progress-placeholder": mixToneCss(props.model.tone, 50),
  "--ui-progress-surface": UI_SURFACE_BACKGROUND,
  "--ui-progress-border": UI_OUTER_BORDER_COLOR,
}));
</script>


<template>
  <div
    ref="root"
    class="ui-progress"
    :class="[
      `ui-progress--${tier}`,
      {
        'ui-progress--no-bg': !model.showBackground,
        'ui-progress--outer-border': model.outerBorder,
        'ui-progress--invalid': !valid,
      },
      fitClass,
    ]"
    :style="rootStyle"
    :data-tier="tier"
    :data-component="'progress_segmented'"
    :data-height-mode="heightMode"
  >
    <div ref="inner" class="ui-progress__inner">
      <div ref="head" class="ui-progress__head">
        <span v-if="showLabel" class="ui-progress__label">{{ model.label }}</span>
        <span class="ui-progress__reading">
          <span class="ui-progress__num">{{ numberText }}</span>
          <span v-if="showUnit" class="ui-progress__unit">{{ model.unit }}</span>
        </span>
      </div>
      <div
        ref="track"
        class="ui-progress__track"
        :style="{ gridTemplateColumns: `repeat(${segmentCount}, minmax(0, 1fr))` }"
        aria-hidden="true"
      >
        <span
          v-for="(cell, index) in cells"
          :key="index"
          class="ui-progress__cell"
          :style="{ '--ui-progress-cell-bg': cell.background }"
        />
      </div>
    </div>
  </div>
</template>

<style scoped>
.ui-progress {
  position: relative;
  box-sizing: border-box;
  display: block;
  width: 100%;
  height: 100%;
  min-width: 0;
  padding: 3px;
  flex: none;
  user-select: none;
}

.ui-progress--outer-border {
  border: 1px solid var(--ui-progress-border);
}

.ui-progress__inner {
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: var(--ui-progress-gap);
  width: 100%;
  height: 100%;
  min-width: 0;
  padding: var(--ui-progress-pad-y) var(--ui-progress-pad-x);
  overflow: hidden;
  background: var(--ui-progress-surface);
}

.ui-progress--no-bg .ui-progress__inner {
  background: transparent;
}

.ui-progress--fit-compact,
.ui-progress--fit-hide-unit,
.ui-progress--fit-hide-label {
  --ui-progress-pad-y: 0px;
  --ui-progress-gap: 0px;
}

.ui-progress--fit-compact .ui-progress__head,
.ui-progress--fit-hide-unit .ui-progress__head,
.ui-progress--fit-hide-label .ui-progress__head {
  row-gap: 2px;
}

.ui-progress__head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  column-gap: 12px;
  row-gap: 4px;
  min-width: 0;
}

.ui-progress__label {
  min-width: 0;
  max-width: 100%;
  color: var(--ui-progress-label);
  font-size: var(--ui-progress-label-fs);
  line-height: 1;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  padding-block: 0.16em;
  margin-block: -0.16em;
}

.ui-progress__reading {
  flex: none;
  display: inline-flex;
  align-items: baseline;
  gap: 0.35em;
  white-space: nowrap;
}

.ui-progress__num {
  color: var(--ui-progress-tone);
  font-family: "JetBrains Mono", "Cascadia Mono", Consolas, monospace;
  font-variant-numeric: tabular-nums;
  font-size: var(--ui-progress-num-fs);
  font-weight: 700;
  line-height: 1;
  letter-spacing: -0.02em;
}

.ui-progress--invalid .ui-progress__num {
  color: var(--ui-progress-placeholder);
}

.ui-progress__unit {
  color: var(--ui-progress-unit-color);
  font-family: "JetBrains Mono", "Cascadia Mono", Consolas, monospace;
  font-size: var(--ui-progress-unit-fs);
  line-height: 1;
}

.ui-progress__track {
  display: grid;
  gap: 2.5px;
  width: 100%;
  height: var(--ui-progress-track-h);
  flex: none;
}

.ui-progress__cell {
  display: block;
  min-width: 0;
  height: 100%;
  background: var(--ui-progress-cell-bg);
}
</style>
