<script setup lang="ts">
import { BASELINE_THEME } from "../../themes/baseline";
import { themeCssVariables } from "../../themes/resolve";
import { UiIcon, UiIconBlock, UiLamp, UiLine, UiText, UiTitle, UiValue } from "../index";

const themeStyle = themeCssVariables(BASELINE_THEME);
const iconNames = [
  "shield",
  "rocket",
  "crosshair",
  "ban",
  "refresh-cw",
  "triangle-exclamation-point",
  "question-mark",
  "not-a-real-icon",
] as const;
</script>

<template>
  <div class="preview" :style="themeStyle">
    <header class="preview__header">
      <h1>sc-remote · UI 组件预览</h1>
      <p>图标加载器（全量 Lucide 按名动态加载）与通用组件样板</p>
    </header>

    <section class="preview__panel">
      <h2>UiIcon · 按名加载与回退</h2>
      <div class="preview__icon-row">
        <div v-for="name in iconNames" :key="name" class="preview__icon-item">
          <UiIcon :name="name" :size="32" />
          <code>{{ name }}</code>
        </div>
      </div>
    </section>

    <section class="preview__panel">
      <h2>UiTitle · 对齐与配色（standard 190×56）</h2>
      <div class="preview__title-row">
        <div class="preview__cell">
          <div class="preview__title-box" style="width: 190px; height: 56px">
            <UiTitle text="动力系统" align="left" />
          </div>
          <code>left · Bright</code>
        </div>
        <div class="preview__cell">
          <div class="preview__title-box" style="width: 190px; height: 56px">
            <UiTitle text="武器" align="center" color="Base" />
          </div>
          <code>center · Base</code>
        </div>
        <div class="preview__cell">
          <div class="preview__title-box" style="width: 190px; height: 56px">
            <UiTitle text="护盾" align="right" color="Critical" />
          </div>
          <code>right · Critical</code>
        </div>
        <div class="preview__cell">
          <div class="preview__title-box" style="width: 190px; height: 56px">
            <UiTitle text="无背景" align="left" :show-background="false" outer-border />
          </div>
          <code>no-bg + outerBorder</code>
        </div>
      </div>
    </section>

    <section class="preview__panel">
      <h2>UiTitle · 尺寸档位（按实际高度自动判档）</h2>
      <div class="preview__title-row">
        <div class="preview__cell">
          <div class="preview__title-box" style="width: 190px; height: 40px">
            <UiTitle text="small 16px" />
          </div>
          <code>40px → small</code>
        </div>
        <div class="preview__cell">
          <div class="preview__title-box" style="width: 190px; height: 56px">
            <UiTitle text="standard 20px" />
          </div>
          <code>56px → standard</code>
        </div>
        <div class="preview__cell">
          <div class="preview__title-box" style="width: 210px; height: 72px">
            <UiTitle text="large 24px" />
          </div>
          <code>72px → large</code>
        </div>
        <div class="preview__cell">
          <div class="preview__title-box" style="width: 240px; height: 128px">
            <UiTitle text="display 32px" align="center" />
          </div>
          <code>128px → display</code>
        </div>
      </div>
    </section>

    <section class="preview__panel">
      <h2>UiText / UiLine / UiIconBlock</h2>
      <div class="preview__title-row">
        <div class="preview__cell">
          <div class="preview__title-box" style="width: 190px; height: 56px">
            <UiText text="等待配对并连接遥测源。" />
          </div>
          <code>text · standard</code>
        </div>
        <div class="preview__cell">
          <div class="preview__title-box" style="width: 190px; height: 56px">
            <UiText text="" color="Base" />
          </div>
          <code>text · empty</code>
        </div>
        <div class="preview__cell">
          <div class="preview__title-box" style="width: 190px; height: 24px">
            <UiLine color="Base" :strength="0.8" />
          </div>
          <code>line · horizontal 80%</code>
        </div>
        <div class="preview__cell">
          <div class="preview__title-box" style="width: 56px; height: 56px">
            <UiIconBlock icon="rocket" color="Base" />
          </div>
          <code>icon · rocket</code>
        </div>
      </div>
    </section>

    <section class="preview__panel">
      <h2>UiValue / UiLamp</h2>
      <div class="preview__title-row">
        <div class="preview__cell">
          <div class="preview__title-box" style="width: 190px; height: 56px">
            <UiValue label="速度" unit="m/s" :precision="1" :value="142.8" lamp-color="Moderate" />
          </div>
          <code>value · standard + lamp</code>
        </div>
        <div class="preview__cell">
          <div class="preview__title-box" style="width: 190px; height: 56px">
            <UiValue label="氧气" unit="%" :multiply="100" :precision="0" :value="0.98" />
          </div>
          <code>value · multiply 100</code>
        </div>
        <div class="preview__cell">
          <div class="preview__title-box" style="width: 190px; height: 56px">
            <UiLamp text="护盾" hint="开" color="Positive" />
          </div>
          <code>lamp · Positive</code>
        </div>
        <div class="preview__cell">
          <div class="preview__title-box" style="width: 190px; height: 56px">
            <UiLamp text="起落架" hint="--" color="Disabled" />
          </div>
          <code>lamp · Disabled</code>
        </div>
      </div>
    </section>
  </div>
</template>

<style>
html,
body {
  margin: 0;
  background: #080808;
}
</style>

<style scoped>
.preview {
  --preview-border: color-mix(in srgb, var(--sc-base) 25%, var(--sc-background) 75%);
  min-height: 100vh;
  padding: 24px;
  box-sizing: border-box;
  background: var(--sc-background);
  color: var(--sc-bright);
  font-family: "Source Han Sans SC", "PingFang SC", "Microsoft YaHei", system-ui, sans-serif;
}

.preview__header h1 {
  margin: 0 0 6px;
  font-size: 20px;
}

.preview__header p {
  margin: 0 0 20px;
  color: color-mix(in srgb, var(--sc-bright) 65%, var(--sc-background));
  font-size: 13px;
}

.preview__panel {
  margin-bottom: 18px;
  padding: 14px;
  border: 1px solid var(--preview-border);
}

.preview__panel h2 {
  margin: 0 0 14px;
  font-size: 14px;
  font-weight: 600;
}

.preview__icon-row,
.preview__title-row {
  display: flex;
  flex-wrap: wrap;
  gap: 20px 28px;
  align-items: flex-end;
}

.preview__icon-item,
.preview__cell {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
}

.preview__icon-item code,
.preview__cell code {
  font-family: "JetBrains Mono", Consolas, monospace;
  font-size: 11px;
  color: color-mix(in srgb, var(--sc-bright) 60%, var(--sc-background));
}

.preview__title-box {
  display: block;
}
</style>
