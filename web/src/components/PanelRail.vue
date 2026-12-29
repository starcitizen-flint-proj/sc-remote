<script setup lang="ts">
import { computed } from "vue";

import {
  contextIcon,
  contextLabel,
  contextShortLabel,
} from "../contexts";
import type { RailPlacement } from "../shell/railPlacement";
import { useRemoteConnection } from "../stores/connection";
import { useContextStore } from "../stores/context";
import { useEditorStore } from "../stores/editor";
import { usePresetStore } from "../stores/preset";
import { useSessionStore } from "../stores/session";
import { UiIcon } from "../ui";
import StatusBadge from "./StatusBadge.vue";

defineProps<{
  placement: RailPlacement;
}>();

defineEmits<{
  openSettings: [];
}>();

const connection = useRemoteConnection();
const session = useSessionStore();
const context = useContextStore();
const editor = useEditorStore();
const presetStore = usePresetStore();

const connectionLabel = computed(() => {
  if (connection.status === "connected") return "遥测已连接";
  if (connection.status === "connecting") return "连接中…";
  return "未连接";
});
const connectionTone = computed(() => {
  if (connection.status === "connected") return "ok";
  if (connection.status === "connecting") return "warn";
  return "neutral";
});
const connectionIcon = computed(() => {
  if (connection.status === "connected") return "wifi";
  if (connection.status === "connecting") return "loader-circle";
  return "wifi-off";
});
const connectionConnecting = computed(() => connection.status === "connecting");
const sessionLabel = computed(() => {
  if (!session.authenticated) return "未配对";
  return session.permission === "controller" ? "控制权限" : "只读权限";
});
const sessionShortLabel = computed(() => {
  if (!session.authenticated) return "未配对";
  return session.permission === "controller" ? "控制" : "只读";
});
const sessionIcon = computed(() => (session.canControl ? "shield-check" : "eye"));
const contextText = computed(() => contextLabel(context.currentId));
const contextShort = computed(() => contextShortLabel(context.currentId));
const contextGlyph = computed(() => contextIcon(context.currentId));
const modeLabel = computed(() => (presetStore.pinned ? "已钉住" : "自动"));
const pinLabel = computed(() => (presetStore.pinned ? "解除钉住" : "钉住"));
const editLabel = computed(() => (editor.editing ? "退出编辑" : "编辑布局"));
const activePresetLabel = computed(() => {
  const item = presetStore.presetOptions.find((option) => option.id === presetStore.activeId);
  if (!item) return "";
  return `${item.name}${item.contextId ? ` · ${contextLabel(item.contextId)}` : ""}`;
});

function onSelectPreset(event: Event): void {
  const value = (event.target as HTMLSelectElement).value;
  if (editor.editing) editor.setEditing(false);
  presetStore.selectPreset(value);
}
</script>

<template>
  <header
    class="panel-rail"
    :class="`panel-rail--${placement}`"
    :data-rail-placement="placement"
  >
    <div class="panel-rail__group panel-rail__status">
      <template v-if="placement === 'left'">
        <div class="panel-rail__status-stack">
          <span
            class="panel-rail__connection"
            :class="`panel-rail__connection--${connectionTone}`"
            :title="connectionLabel"
          >
            <UiIcon
              :name="connectionIcon"
              :size="20"
              :label="`连接状态：${connectionLabel}`"
              :class="{ 'panel-rail__spin': connectionConnecting }"
            />
          </span>
          <span class="panel-rail__permission" :title="sessionLabel">
            <UiIcon :name="sessionIcon" :size="18" :label="`权限：${sessionLabel}`" />
            <span class="panel-rail__short-label">{{ sessionShortLabel }}</span>
          </span>
        </div>
      </template>
      <template v-else>
        <StatusBadge :label="connectionLabel" :tone="connectionTone" />
        <StatusBadge :label="sessionLabel" :tone="session.canControl ? 'warn' : 'neutral'" />
      </template>
      <div
        class="panel-rail__context"
        data-testid="current-context"
        :title="`上下文：${contextText} · ${modeLabel}`"
      >
        <template v-if="placement === 'left'">
          <UiIcon :name="contextGlyph" :size="20" />
          <span class="panel-rail__context-name">{{ contextShort }}</span>
          <span class="panel-rail__context-mode">{{ modeLabel }}</span>
        </template>
        <template v-else>上下文：{{ contextText }} · {{ modeLabel }}</template>
      </div>
    </div>

    <div class="panel-rail__group panel-rail__switch">
      <label class="panel-rail__field">
        <span v-if="placement === 'top'">预设</span>
        <select
          class="panel-rail__select"
          aria-label="切换预设"
          :title="activePresetLabel"
          :value="presetStore.activeId"
          @change="onSelectPreset"
        >
          <option v-for="item in presetStore.presetOptions" :key="item.id" :value="item.id">
            {{ item.name }}{{ item.contextId ? ` · ${contextLabel(item.contextId)}` : "" }}
          </option>
        </select>
      </label>
      <button
        type="button"
        class="panel-rail__button"
        :class="{ 'panel-rail__button--active': presetStore.pinned }"
        :aria-pressed="presetStore.pinned"
        :aria-label="pinLabel"
        :title="pinLabel"
        @click="presetStore.togglePin()"
      >
        <template v-if="placement === 'left'">
          <UiIcon :name="presetStore.pinned ? 'pin-off' : 'pin'" :size="20" />
        </template>
        <template v-else>{{ pinLabel }}</template>
      </button>
    </div>

    <div class="panel-rail__group panel-rail__control">
      <button
        type="button"
        class="panel-rail__button"
        :class="{ 'panel-rail__button--active': editor.editing }"
        :aria-pressed="editor.editing"
        :aria-label="editLabel"
        :title="editLabel"
        @click="editor.setEditing(!editor.editing)"
      >
        <template v-if="placement === 'left'">
          <UiIcon :name="editor.editing ? 'check' : 'pencil'" :size="20" />
        </template>
        <template v-else>{{ editLabel }}</template>
      </button>
      <button
        type="button"
        class="panel-rail__button"
        data-testid="open-settings"
        aria-label="设置"
        title="设置"
        @click="$emit('openSettings')"
      >
        <template v-if="placement === 'left'">
          <UiIcon name="settings" :size="20" />
        </template>
        <template v-else>设置</template>
      </button>
    </div>
  </header>
</template>

<style scoped>
.panel-rail {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 16px;
  padding: 8px 12px;
  border-bottom: 1px solid var(--sc-border);
  background: var(--sc-surface);
}

.panel-rail__group {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.panel-rail__status {
  flex: 1 1 auto;
}

.panel-rail__switch {
  flex: 1 1 auto;
  justify-content: center;
}

.panel-rail__control {
  flex: 0 0 auto;
}

.panel-rail__context {
  color: var(--sc-muted);
  font-size: 0.8rem;
  white-space: nowrap;
}

.panel-rail__field {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--sc-muted);
  font-size: 0.8rem;
}

.panel-rail__select {
  max-width: 220px;
  padding: 4px 8px;
  border: 1px solid var(--sc-border);
  background: var(--sc-bg);
  color: var(--sc-text);
  font: inherit;
}

.panel-rail__button {
  padding: 4px 10px;
  border: 1px solid var(--sc-border);
  background: var(--sc-bg);
  color: var(--sc-text);
  font: inherit;
  cursor: pointer;
}

.panel-rail__button:hover:not(:disabled) {
  border-color: var(--sc-base);
}

.panel-rail__button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.panel-rail__button--active {
  border-color: var(--sc-base);
  color: var(--sc-base);
}

/* 左侧竖栏：沿长边方向布置，内容纵向堆叠并占满栏宽 */
.panel-rail--left {
  width: clamp(88px, 12vw, 96px);
  height: 100%;
  flex-direction: column;
  flex-wrap: nowrap;
  align-items: stretch;
  gap: 12px;
  padding: 8px;
  overflow-y: auto;
  border-right: 1px solid var(--sc-border);
  border-bottom: none;
}

.panel-rail--left .panel-rail__group {
  flex: none;
  flex-direction: column;
  align-items: stretch;
  gap: 6px;
  width: 100%;
}

.panel-rail--left .panel-rail__control {
  margin-top: auto;
}

.panel-rail__status-stack {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  width: 100%;
}

.panel-rail__connection,
.panel-rail__permission {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  width: 100%;
  color: var(--sc-muted);
  font-size: 0.7rem;
  line-height: 1.2;
  text-align: center;
}

.panel-rail__connection--ok {
  color: var(--sc-positive);
}

.panel-rail__connection--warn {
  color: var(--sc-moderate);
}

.panel-rail__connection--neutral {
  color: var(--sc-muted);
}

.panel-rail__spin {
  animation: panel-rail-spin 1.1s linear infinite;
}

@keyframes panel-rail-spin {
  to {
    transform: rotate(360deg);
  }
}

.panel-rail--left .panel-rail__context {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  width: 100%;
  padding: 4px 0;
  border-top: 1px solid var(--sc-border);
  border-bottom: 1px solid var(--sc-border);
  font-size: 0.74rem;
  line-height: 1.3;
  text-align: center;
  white-space: normal;
}

.panel-rail__context-name {
  color: var(--sc-text);
  font-weight: 600;
}

.panel-rail__context-mode {
  color: var(--sc-base);
  font-size: 0.7rem;
}

.panel-rail--left .panel-rail__field {
  flex-direction: column;
  align-items: stretch;
  gap: 4px;
  width: 100%;
}

.panel-rail--left .panel-rail__select {
  width: 100%;
  max-width: 100%;
  min-width: 0;
  padding: 4px;
  font-size: 0.76rem;
}

.panel-rail--left .panel-rail__button {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  min-height: 40px;
  padding: 6px 4px;
  font-size: 0.78rem;
  line-height: 1.2;
}

@media (max-width: 720px) {
  .panel-rail--top .panel-rail__status,
  .panel-rail--top .panel-rail__switch,
  .panel-rail--top .panel-rail__control {
    flex: 1 1 100%;
    justify-content: flex-start;
  }
}
</style>
