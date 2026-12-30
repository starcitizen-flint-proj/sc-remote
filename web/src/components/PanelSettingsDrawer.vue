<script setup lang="ts">
import { computed, ref, watch } from "vue";

import { contextLabel } from "../contexts";
import { useActionSpecsStore } from "../stores/actionSpecs";
import { useCanvasStore } from "../stores/canvas";
import { useRemoteConnection } from "../stores/connection";
import { useContextStore } from "../stores/context";
import { useNormalizedState } from "../stores/normalizedState";
import { usePresetStore } from "../stores/preset";
import { useSessionStore } from "../stores/session";
import { useThemeStore } from "../stores/theme";
import { useUiPackStore } from "../stores/uiPack";
import type { ThemePalette, ThemeSlotName } from "../themes/types";

const props = defineProps<{
  open: boolean;
}>();

const emit = defineEmits<{
  close: [];
}>();

const canvas = useCanvasStore();
const presetStore = usePresetStore();
const theme = useThemeStore();
const uiPack = useUiPackStore();
const connection = useRemoteConnection();
const context = useContextStore();
const actionSpecs = useActionSpecsStore();
const normalized = useNormalizedState();
const session = useSessionStore();
const fileInput = ref<HTMLInputElement | null>(null);

const PREVIEW_SLOTS: readonly ThemeSlotName[] = [
  "Base",
  "Accent1",
  "Accent2",
  "Positive",
  "Moderate",
  "Critical",
  "Bright",
  "Background",
];

watch(
  () => props.open,
  (open) => {
    if (open && theme.catalog === null && !theme.loading) void theme.loadCatalog();
    if (open && uiPack.catalog === null && !uiPack.catalogLoading) void uiPack.loadCatalog();
  },
  { immediate: true },
);

const specifiedAvailable = computed(() =>
  theme.availableThemes.some((palette) => palette.id === theme.settings.specifiedThemeId),
);

const modeHint = computed(() => {
  if (theme.settings.mode === "specified") {
    return "指定主题：所有场景都使用下方选择的色卡。";
  }
  if (theme.manufacturer) {
    return `跟随厂商：载具内按厂商匹配色卡（当前厂商：${theme.manufacturer}），未知厂商或离开载具时使用指定主题。`;
  }
  return "跟随厂商：进入载具后自动匹配厂商色卡；当前不在载具内，使用指定主题。";
});

function paletteLabel(palette: ThemePalette): string {
  const parts = [palette.id];
  if (palette.manufacturer) parts.push(palette.manufacturer.name_zh);
  if (palette.source === "user") parts.push("用户");
  return parts.join(" · ");
}

function onSelectTheme(event: Event): void {
  theme.setSpecifiedTheme((event.target as HTMLSelectElement).value);
}

const currentPreset = computed(() => presetStore.preset);
const currentContextLabel = computed(() =>
  currentPreset.value.context_id ? contextLabel(currentPreset.value.context_id) : "手动页面",
);

const diagnostics = computed(() => {
  const statusText =
    connection.status === "connected"
      ? "已连接"
      : connection.status === "connecting"
        ? "连接中"
        : "未连接";
  const specCount = Object.keys(actionSpecs.specs).length;
  const holdableCount = Object.values(actionSpecs.specs).filter((spec) => spec.holdable).length;
  const info = session.session;
  return {
    connection: `${statusText}${connection.lastError ? ` · ${connection.lastError}` : ""}`,
    reconnect: connection.reconnectAttempt > 0 ? `第 ${connection.reconnectAttempt} 次重连` : "—",
    sessionInvalid: connection.sessionInvalid ? "是" : "否",
    permission: session.authenticated
      ? session.permission === "controller"
        ? "控制权限"
        : "只读权限"
      : "未配对",
    sessionExpiry: info?.expires_at ?? "—",
    gameConnection: normalized.connectionId ?? "—",
    stateVersion: normalized.version !== null ? `v${normalized.version}` : "—",
    snapshot: normalized.needsSnapshot ? "需要快照" : "已就绪",
    context: context.currentId
      ? `${contextLabel(context.currentId)}（${context.currentId}）`
      : "—",
    contextReason: context.reason ?? "—",
    contextPriority: context.priority !== null ? String(context.priority) : "—",
    contextTime: context.occurredAt ?? "—",
    actionSpecs: actionSpecs.loaded
      ? `${specCount} 项（可按住 ${holdableCount}）`
      : "未加载",
    actionSpecsConnection: actionSpecs.connectionId ?? "—",
    preset: `${currentPreset.value.name}（${currentContextLabel.value}）`,
    pinned: presetStore.pinned ? "已钉住" : "自动",
  };
});

const packOptions = computed(() => {
  const options = [
    {
      value: "builtin:default",
      label: "内置默认（builtin:default）",
      active:
        uiPack.activeSelection.source === "builtin" && uiPack.activeSelection.id === "default",
    },
  ];
  const visibleIds = new Set<string>();
  for (const pack of uiPack.catalog?.packs ?? []) {
    visibleIds.add(pack.id);
    options.push({
      value: `external:${pack.id}`,
      label: `${pack.name}（external:${pack.id} · v${pack.version}）`,
      active:
        uiPack.activeSelection.source === "external" && uiPack.activeSelection.id === pack.id,
    });
  }
  if (
    uiPack.savedSelection.source === "external" &&
    !visibleIds.has(uiPack.savedSelection.id)
  ) {
    options.push({
      value: `external:${uiPack.savedSelection.id}`,
      label: `external:${uiPack.savedSelection.id}（不可用或未加载）`,
      active: false,
    });
  }
  return options;
});

const selectedPackKey = computed(
  () => `${uiPack.savedSelection.source}:${uiPack.savedSelection.id}`,
);

function onSelectPack(event: Event): void {
  const select = event.target as HTMLSelectElement;
  if (!uiPack.selectByKey(select.value)) {
    select.value = selectedPackKey.value;
  }
}

function reloadPage(): void {
  if (typeof window !== "undefined") window.location.reload();
}

function restoreBuiltin(): void {
  if (uiPack.restoreBuiltinSelection()) reloadPage();
}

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

function deleteCurrent(): void {
  presetStore.deletePreset(presetStore.activeId);
}
</script>

<template>
  <div v-if="open" class="panel-drawer__overlay" @click.self="emit('close')">
    <aside class="panel-drawer" role="dialog" aria-label="面板设置">
      <header class="panel-drawer__header">
        <h2>设置</h2>
        <button type="button" class="panel-drawer__button" @click="emit('close')">关闭</button>
      </header>

      <section class="panel-drawer__section">
        <h3>画布缩放</h3>
        <div class="panel-drawer__row">
          <button
            type="button"
            class="panel-drawer__button"
            aria-label="缩小"
            @click="canvas.stepZoom(-0.05)"
          >
            −
          </button>
          <span class="panel-drawer__value" data-testid="zoom-percent">{{ canvas.zoomPercent }}%</span>
          <button
            type="button"
            class="panel-drawer__button"
            aria-label="放大"
            @click="canvas.stepZoom(0.05)"
          >
            +
          </button>
          <button
            type="button"
            class="panel-drawer__button"
            :class="{ 'panel-drawer__button--active': canvas.zoomMode === 'fit' }"
            @click="canvas.fitToScreen()"
          >
            适应屏幕
          </button>
        </div>
        <p class="panel-drawer__hint">
          {{ canvas.zoomMode === "fit" ? "适应屏幕" : "手动缩放" }} · 50%–200%，步进 5%
        </p>
      </section>

      <section class="panel-drawer__section">
        <h3>主题</h3>
        <div class="panel-drawer__row" role="group" aria-label="主题模式">
          <button
            type="button"
            class="panel-drawer__button"
            :class="{ 'panel-drawer__button--active': theme.settings.mode === 'follow_manufacturer' }"
            :aria-pressed="theme.settings.mode === 'follow_manufacturer'"
            @click="theme.setMode('follow_manufacturer')"
          >
            跟随厂商
          </button>
          <button
            type="button"
            class="panel-drawer__button"
            :class="{ 'panel-drawer__button--active': theme.settings.mode === 'specified' }"
            :aria-pressed="theme.settings.mode === 'specified'"
            @click="theme.setMode('specified')"
          >
            指定主题
          </button>
        </div>
        <p class="panel-drawer__hint">{{ modeHint }}</p>
        <label class="panel-drawer__field">
          <span>指定主题色卡</span>
          <select
            class="panel-drawer__select"
            aria-label="指定主题"
            :value="theme.settings.specifiedThemeId"
            :disabled="theme.availableThemes.length === 0"
            @change="onSelectTheme"
          >
            <option v-for="palette in theme.availableThemes" :key="palette.id" :value="palette.id">
              {{ paletteLabel(palette) }}
            </option>
            <option
              v-if="!specifiedAvailable && !theme.loading"
              :value="theme.settings.specifiedThemeId"
            >
              {{ theme.settings.specifiedThemeId }}（不可用或未加载，回退 DEFAULT）
            </option>
          </select>
        </label>
        <div
          class="panel-drawer__swatches"
          data-testid="theme-preview"
          :aria-label="`指定主题色卡预览：${theme.specifiedPalette.id}`"
        >
          <span
            v-for="slot in PREVIEW_SLOTS"
            :key="slot"
            class="panel-drawer__swatch"
            :style="{ backgroundColor: theme.specifiedPalette.slots[slot] }"
            :title="`${slot}: ${theme.specifiedPalette.slots[slot]}`"
            :data-slot="slot"
          />
        </div>
        <p class="panel-drawer__hint">
          指定主题预览：{{ theme.specifiedPalette.id }} · 当前生效：{{ theme.activePalette.id }}
        </p>
        <p v-if="theme.loading" class="panel-drawer__hint">主题目录加载中…</p>
        <p v-if="theme.error" class="panel-drawer__error" role="alert">{{ theme.error }}</p>
      </section>

      <section class="panel-drawer__section" data-testid="ui-pack-settings">
        <h3>组件外观包</h3>
        <p class="panel-drawer__hint">
          当前生效：<span data-testid="ui-pack-active">{{ uiPack.activeLabel }}</span>
        </p>
        <label class="panel-drawer__field">
          <span>设备外观包</span>
          <select
            class="panel-drawer__select"
            aria-label="组件外观包"
            data-testid="ui-pack-select"
            :value="selectedPackKey"
            :disabled="uiPack.catalogLoading && uiPack.catalog === null"
            @change="onSelectPack"
          >
            <option v-for="option in packOptions" :key="option.value" :value="option.value">
              {{ option.label }}{{ option.active ? " · 当前生效" : "" }}
            </option>
          </select>
        </label>
        <p v-if="uiPack.forcedBuiltin" class="panel-drawer__hint" data-testid="ui-pack-forced">
          当前页面已强制使用内置外观（?ui-pack=builtin）。
        </p>
        <p v-if="uiPack.catalogLoading && uiPack.catalog === null" class="panel-drawer__hint">
          外观包目录加载中…
        </p>
        <p
          v-if="uiPack.catalogError"
          class="panel-drawer__error"
          role="alert"
          data-testid="ui-pack-catalog-error"
        >
          {{ uiPack.catalogError }}（未更改当前选择）
        </p>
        <p
          v-if="!uiPack.savedExternalAvailable"
          class="panel-drawer__error"
          role="alert"
          data-testid="ui-pack-saved-unavailable"
        >
          已保存的选择不可用，当前使用内置外观。
        </p>
        <p
          v-if="uiPack.storageError"
          class="panel-drawer__error"
          role="alert"
          data-testid="ui-pack-storage-error"
        >
          {{ uiPack.storageError }}
        </p>
        <div v-if="uiPack.reloadRequired" class="panel-drawer__row" data-testid="ui-pack-reload-hint">
          <span class="panel-drawer__hint">已保存，刷新页面后生效。</span>
          <button
            type="button"
            class="panel-drawer__button"
            data-testid="ui-pack-refresh"
            @click="reloadPage"
          >
            立即刷新
          </button>
          <button
            type="button"
            class="panel-drawer__button"
            data-testid="ui-pack-restore"
            @click="restoreBuiltin"
          >
            恢复内置
          </button>
        </div>
        <p v-else class="panel-drawer__hint">
          切换已安装外观包后刷新页面生效；本页不加载未选中的包。
        </p>
      </section>

      <section class="panel-drawer__section">
        <h3>预设</h3>
        <p class="panel-drawer__hint">
          当前：{{ currentPreset.name }}（{{ currentContextLabel }}）
        </p>
        <div class="panel-drawer__row">
          <button type="button" class="panel-drawer__button" @click="fileInput?.click()">
            导入预设
          </button>
          <button type="button" class="panel-drawer__button" @click="exportPreset">
            导出当前预设
          </button>
          <button type="button" class="panel-drawer__button" @click="presetStore.resetDefault()">
            恢复默认
          </button>
          <button type="button" class="panel-drawer__button" @click="deleteCurrent">
            删除当前预设
          </button>
          <input
            ref="fileInput"
            class="visually-hidden"
            type="file"
            accept="application/json,.json"
            @change="onPresetFile"
          />
        </div>
        <p v-if="presetStore.importError" class="panel-drawer__error" role="alert">
          {{ presetStore.importError }}
        </p>
      </section>

      <section class="panel-drawer__section" data-testid="connection-diagnostics">
        <h3>连接诊断</h3>
        <dl class="panel-drawer__diagnostics">
          <dt>遥测连接</dt>
          <dd data-testid="diag-connection">{{ diagnostics.connection }}</dd>
          <dt>重连</dt>
          <dd>{{ diagnostics.reconnect }}</dd>
          <dt>会话失效</dt>
          <dd>{{ diagnostics.sessionInvalid }}</dd>
          <dt>会话权限</dt>
          <dd>{{ diagnostics.permission }}</dd>
          <dt>会话到期</dt>
          <dd>{{ diagnostics.sessionExpiry }}</dd>
          <dt>游戏连接</dt>
          <dd data-testid="diag-game-connection">{{ diagnostics.gameConnection }}</dd>
          <dt>状态版本</dt>
          <dd data-testid="diag-state-version">{{ diagnostics.stateVersion }}</dd>
          <dt>快照</dt>
          <dd>{{ diagnostics.snapshot }}</dd>
          <dt>上下文</dt>
          <dd data-testid="diag-context">{{ diagnostics.context }}</dd>
          <dt>切换原因</dt>
          <dd>{{ diagnostics.contextReason }} · 优先级 {{ diagnostics.contextPriority }}</dd>
          <dt>上下文时间</dt>
          <dd>{{ diagnostics.contextTime }}</dd>
          <dt>动作规格</dt>
          <dd data-testid="diag-action-specs">{{ diagnostics.actionSpecs }}</dd>
          <dt>规格连接</dt>
          <dd>{{ diagnostics.actionSpecsConnection }}</dd>
          <dt>当前预设</dt>
          <dd data-testid="diag-preset">{{ diagnostics.preset }}</dd>
          <dt>钉住</dt>
          <dd>{{ diagnostics.pinned }}</dd>
        </dl>
      </section>
    </aside>
  </div>
</template>

<style scoped>
.panel-drawer__overlay {
  position: absolute;
  inset: 0;
  z-index: 40;
  background: rgb(0 0 0 / 45%);
}

.panel-drawer {
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  width: min(360px, 100vw);
  padding: 16px;
  overflow-y: auto;
  border-left: 1px solid var(--sc-border);
  background: var(--sc-surface);
  color: var(--sc-text);
}

.panel-drawer__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 12px;
}

.panel-drawer__header h2,
.panel-drawer__section h3 {
  margin: 0;
}

.panel-drawer__header h2 {
  font-size: 1rem;
}

.panel-drawer__section {
  margin-bottom: 18px;
}

.panel-drawer__section h3 {
  margin-bottom: 8px;
  color: var(--sc-muted);
  font-size: 0.82rem;
  font-weight: 600;
}

.panel-drawer__row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.panel-drawer__value {
  min-width: 48px;
  text-align: center;
  font-variant-numeric: tabular-nums;
}

.panel-drawer__field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-top: 8px;
  color: var(--sc-muted);
  font-size: 0.76rem;
}

.panel-drawer__select {
  width: 100%;
  padding: 4px 6px;
  border: 1px solid var(--sc-border);
  background: var(--sc-bg);
  color: var(--sc-text);
  font: inherit;
  font-size: 0.82rem;
}

.panel-drawer__select:disabled {
  opacity: 0.6;
}

.panel-drawer__swatches {
  display: flex;
  gap: 4px;
  margin-top: 8px;
}

.panel-drawer__swatch {
  width: 24px;
  height: 20px;
  border: 1px solid var(--sc-border);
}

.panel-drawer__hint {
  margin: 6px 0 0;
  color: var(--sc-muted);
  font-size: 0.76rem;
}

.panel-drawer__error {
  margin: 8px 0 0;
  color: var(--sc-critical);
  font-size: 0.78rem;
}

.panel-drawer__button {
  padding: 4px 10px;
  border: 1px solid var(--sc-border);
  background: var(--sc-bg);
  color: var(--sc-text);
  font: inherit;
  cursor: pointer;
}

.panel-drawer__button:hover {
  border-color: var(--sc-base);
}

.panel-drawer__button--active {
  border-color: var(--sc-base);
  color: var(--sc-base);
}

.panel-drawer__diagnostics {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 4px 10px;
  margin: 0;
  font-size: 0.76rem;
}

.panel-drawer__diagnostics dt {
  color: var(--sc-muted);
}

.panel-drawer__diagnostics dd {
  margin: 0;
  overflow-wrap: anywhere;
}
</style>
