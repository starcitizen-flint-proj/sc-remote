<script setup lang="ts">
import { computed } from "vue";

import { contextLabel } from "../contexts";
import { useRemoteConnection } from "../stores/connection";
import { useContextStore } from "../stores/context";
import { useEditorStore } from "../stores/editor";
import { usePresetStore } from "../stores/preset";
import { useSessionStore } from "../stores/session";
import StatusBadge from "./StatusBadge.vue";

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
const sessionLabel = computed(() => {
  if (!session.authenticated) return "未配对";
  return session.permission === "controller" ? "控制权限" : "只读权限";
});
const contextText = computed(() => contextLabel(context.currentId));
const modeLabel = computed(() => (presetStore.pinned ? "已钉住" : "自动"));

function onSelectPreset(event: Event): void {
  const value = (event.target as HTMLSelectElement).value;
  if (editor.editing) editor.setEditing(false);
  presetStore.selectPreset(value);
}
</script>

<template>
  <header class="panel-topbar">
    <div class="panel-topbar__group panel-topbar__status">
      <StatusBadge :label="connectionLabel" :tone="connectionTone" />
      <StatusBadge :label="sessionLabel" :tone="session.canControl ? 'warn' : 'neutral'" />
      <span class="panel-topbar__context" data-testid="current-context">
        上下文：{{ contextText }} · {{ modeLabel }}
      </span>
    </div>

    <div class="panel-topbar__group panel-topbar__switch">
      <label class="panel-topbar__field">
        <span>预设</span>
        <select
          class="panel-topbar__select"
          aria-label="切换预设"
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
        class="panel-topbar__button"
        :class="{ 'panel-topbar__button--active': presetStore.pinned }"
        :aria-pressed="presetStore.pinned"
        @click="presetStore.togglePin()"
      >
        {{ presetStore.pinned ? "解除钉住" : "钉住" }}
      </button>
    </div>

    <div class="panel-topbar__group panel-topbar__control">
      <button
        type="button"
        class="panel-topbar__button"
        :class="{ 'panel-topbar__button--active': editor.editing }"
        :aria-pressed="editor.editing"
        @click="editor.setEditing(!editor.editing)"
      >
        {{ editor.editing ? "退出编辑" : "编辑布局" }}
      </button>
      <button
        type="button"
        class="panel-topbar__button"
        data-testid="open-settings"
        @click="$emit('openSettings')"
      >
        设置
      </button>
    </div>
  </header>
</template>

<style scoped>
.panel-topbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 16px;
  padding: 8px 12px;
  border-bottom: 1px solid var(--sc-border);
  background: var(--sc-surface);
}

.panel-topbar__group {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.panel-topbar__status {
  flex: 1 1 auto;
}

.panel-topbar__switch {
  flex: 1 1 auto;
  justify-content: center;
}

.panel-topbar__control {
  flex: 0 0 auto;
}

.panel-topbar__context {
  color: var(--sc-muted);
  font-size: 0.8rem;
  white-space: nowrap;
}

.panel-topbar__field {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--sc-muted);
  font-size: 0.8rem;
}

.panel-topbar__select {
  max-width: 220px;
  padding: 4px 8px;
  border: 1px solid var(--sc-border);
  background: var(--sc-bg);
  color: var(--sc-text);
  font: inherit;
}

.panel-topbar__button {
  padding: 4px 10px;
  border: 1px solid var(--sc-border);
  background: var(--sc-bg);
  color: var(--sc-text);
  font: inherit;
  cursor: pointer;
}

.panel-topbar__button:hover:not(:disabled) {
  border-color: var(--sc-base);
}

.panel-topbar__button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.panel-topbar__button--active {
  border-color: var(--sc-base);
  color: var(--sc-base);
}

@media (max-width: 720px) {
  .panel-topbar__status,
  .panel-topbar__switch,
  .panel-topbar__control {
    flex: 1 1 100%;
    justify-content: flex-start;
  }
}
</style>
