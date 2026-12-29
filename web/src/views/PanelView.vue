<script setup lang="ts">
import { darkTheme, NButton, NCard, NConfigProvider } from "naive-ui";
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useRouter } from "vue-router";

import PresetRenderer from "../components/PresetRenderer.vue";
import StatusBadge from "../components/StatusBadge.vue";
import { useRemoteConnection } from "../stores/connection";
import { useNormalizedState } from "../stores/normalizedState";
import { usePresetStore } from "../stores/preset";
import { useSessionStore } from "../stores/session";
import { useThemeStore } from "../stores/theme";
import { buildNaiveThemeOverrides } from "../themes/naive";

const router = useRouter();
const normalized = useNormalizedState();
const session = useSessionStore();
const connection = useRemoteConnection();
const presetStore = usePresetStore();
const theme = useThemeStore();
const fileInput = ref<HTMLInputElement | null>(null);

const panelThemeOverrides = computed(() =>
  buildNaiveThemeOverrides(theme.activePalette.slots),
);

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

onMounted(async () => {
  if (!session.authenticated) {
    await session.refreshSession();
  }
  if (!session.authenticated) {
    await router.replace({ name: "pair" });
    return;
  }
  connection.connect();
  void theme.loadCatalog();
});

watch(
  () => connection.sessionInvalid,
  (invalid) => {
    if (invalid) void router.replace({ name: "pair" });
  },
);

onBeforeUnmount(() => connection.disconnect());

async function onPresetFile(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  presetStore.importJson(await file.text());
  input.value = "";
}

function exportPreset(): void {
  const blob = new Blob([presetStore.exportJson], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "sc-remote-preset.json";
  link.click();
  URL.revokeObjectURL(url);
}
</script>

<template>
  <NConfigProvider :theme="darkTheme" :theme-overrides="panelThemeOverrides">
    <main class="app-shell" :style="theme.cssVariables" :data-theme="theme.activePalette.id">
      <header class="app-shell__header">
        <div>
          <p class="app-shell__eyebrow">STAR CITIZEN REMOTE PANEL · 非官方项目</p>
          <h1 class="app-shell__title">sc-remote</h1>
        </div>
        <div class="app-shell__badges">
          <StatusBadge :label="connectionLabel" :tone="connectionTone" />
          <StatusBadge :label="sessionLabel" :tone="session.canControl ? 'warn' : 'neutral'" />
        </div>
      </header>

      <NCard :title="`预设：${presetStore.preset.name}`" size="small" class="panel-card">
        <div class="panel-toolbar">
          <span class="hint">
            游戏连接：{{ normalized.connectionId ?? "未连接" }} · 状态版本：{{ normalized.version ?? "—" }}
          </span>
          <div class="actions">
            <NButton size="tiny" @click="fileInput?.click()">导入预设</NButton>
            <NButton size="tiny" @click="exportPreset">导出预设</NButton>
            <NButton size="tiny" @click="presetStore.resetDefault()">恢复默认</NButton>
            <input
              ref="fileInput"
              class="visually-hidden"
              type="file"
              accept="application/json,.json"
              @change="onPresetFile"
            />
          </div>
        </div>
        <p v-if="presetStore.importError" class="error-text" role="alert">
          预设导入失败：{{ presetStore.importError }}
        </p>
        <p v-if="connection.lastError" class="error-text">{{ connection.lastError }}</p>

        <PresetRenderer :preset="presetStore.preset" :state="normalized.state" />

        <p class="hint panel-footnote">
          动作仅由玩家显式操作触发，并经服务端 Action Guard 校验；状态变化不会触发任何动作。
        </p>
      </NCard>
    </main>
  </NConfigProvider>
</template>
