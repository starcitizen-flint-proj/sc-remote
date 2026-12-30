<script setup lang="ts">
import { computed, reactive, ref, watch } from "vue";

import presetSchema from "../../../contracts/presets/v1/preset.schema.json";
import {
  getComponentCatalog,
  getPresetConcepts,
  type CatalogFieldHelp,
} from "../catalog/presetCatalog";
import { CONTEXT_LABELS } from "../contexts";
import { type JsonObject, isPlainObject } from "../contracts";
import { getComponent, listComponents } from "./registry";
import { useEditorStore } from "../stores/editor";
import { useNormalizedState } from "../stores/normalizedState";
import { usePresetStore } from "../stores/preset";
import type { ComponentInstance, Preset } from "../presets/types";
import SchemaForm from "./SchemaForm.vue";

type Schema = Record<string, unknown>;
type SectionKey = "config" | "binding" | "action";

const editor = useEditorStore();
const normalized = useNormalizedState();
const presetStore = usePresetStore();

const DEFS = (presetSchema as unknown as { $defs: Record<string, Schema> }).$defs;
const manifests = listComponents();
const GLOBAL_FIELD_HELP: Record<string, CatalogFieldHelp> = Object.fromEntries(
  getPresetConcepts().topics.flatMap((topic) => Object.entries(topic.fields ?? {})),
);

const draft = ref<Preset>(clone(presetStore.preset));
const jsonModes = reactive<Record<string, boolean>>({});
const jsonTexts = reactive<Record<string, string>>({});
const newComponentId = ref("value");

const newComponentCatalog = computed(() => getComponentCatalog(newComponentId.value));

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function sameJson(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

watch(
  () => presetStore.preset,
  (next) => {
    if (!sameJson(next, draft.value)) {
      draft.value = clone(next);
      for (const key of Object.keys(jsonTexts)) delete jsonTexts[key];
    }
  },
);

watch(
  () => editor.selectedId,
  () => {
    for (const key of Object.keys(jsonTexts)) delete jsonTexts[key];
  },
);

const selected = computed<ComponentInstance | null>(() => {
  if (editor.selectedId === null) return null;
  return draft.value.components.find((item) => item.id === editor.selectedId) ?? null;
});

const selectedManifest = computed(() =>
  selected.value ? getComponent(selected.value.component, selected.value.component_version) : undefined,
);

const selectedCatalog = computed(() =>
  selected.value
    ? getComponentCatalog(selected.value.component, selected.value.component_version)
    : undefined,
);

const isInput = computed(() => selectedManifest.value?.kind === "input");
const isSwitch = computed(() => selected.value?.component === "switch");
const isNonSwitchInput = computed(
  () => isInput.value && !isSwitch.value,
);
const supportsBinding = computed(() => {
  const id = selected.value?.component;
  return !["icon", "line"].includes(id ?? "");
});
const bindingOptional = computed(() => {
  const id = selected.value?.component;
  return ["title", "text", "lamp", "tap", "hold", "timed_hold", "confirm"].includes(id ?? "");
});
const hasBinding = computed(() => selected.value?.binding !== undefined);
const hasSplitAvailability = computed(() =>
  isPlainObject(selected.value?.binding)
    ? Object.prototype.hasOwnProperty.call(selected.value?.binding, "enabled_path")
    : false,
);

function bindingDefault(componentId: string): JsonObject {
  if (componentId === "title" || componentId === "text") return { path: "game.state" };
  if (componentId === "lamp") {
    return {
      path: "game.state",
      cases: [
        { match: { in: ["GAME_STATE_IN_GAME"] }, hint: "游戏内", color: "Positive" },
      ],
      default: { hint: "--", color: "Disabled" },
    };
  }
  return {
    path: "vehicle.lights_enabled",
    cases: [{ match: { eq: true }, label: "开", available: true }],
    default: { label: "关", available: false },
  };
}

function commitDraft(): void {
  editor.commit(clone(draft.value));
}

function contextOptions(): Array<{ id: string; label: string }> {
  return Object.entries(CONTEXT_LABELS).map(([id, label]) => ({ id, label }));
}

function onContextChange(event: Event): void {
  const value = (event.target as HTMLSelectElement).value;
  if (value === "") delete draft.value.context_id;
  else draft.value.context_id = value;
  commitDraft();
}

function updateLayoutField(field: "columns" | "rows" | "cell_size", event: Event): void {
  const raw = (event.target as HTMLInputElement).value;
  if (raw === "") return;
  const value = Number(raw);
  if (!Number.isFinite(value)) return;
  draft.value.layout[field] = Math.max(1, Math.round(value));
  commitDraft();
}

function updatePlacementField(
  field: "x" | "y" | "w" | "h",
  event: Event,
): void {
  const component = selected.value;
  if (!component) return;
  const raw = (event.target as HTMLInputElement).value;
  if (raw === "") return;
  const value = Number(raw);
  if (!Number.isFinite(value)) return;
  const next = { ...component.placement, [field]: Math.round(value) };
  draft.value = {
    ...draft.value,
    components: draft.value.components.map((item) =>
      item.id === component.id ? { ...item, placement: next } : item,
    ),
  };
  commitDraft();
}

function sectionKey(field: SectionKey): string {
  return `${selected.value?.id ?? ""}:${field}`;
}

function isJsonMode(field: SectionKey): boolean {
  return jsonModes[sectionKey(field)] === true;
}

function toggleJsonMode(field: SectionKey): void {
  const key = sectionKey(field);
  const next = !jsonModes[key];
  jsonModes[key] = next;
  if (next) {
    const value = selected.value?.[field];
    jsonTexts[key] = JSON.stringify(value ?? null, null, 2);
  } else {
    delete jsonTexts[key];
  }
}

function sectionValue(field: SectionKey): unknown {
  return selected.value?.[field];
}

function setSection(field: SectionKey, value: unknown): void {
  if (!selected.value) return;
  let normalized =
    value === undefined || value === null
      ? undefined
      : isPlainObject(value)
        ? clone(value as JsonObject)
        : undefined;
  if (field === "binding" && normalized !== undefined) {
    const enabledPath = normalized.enabled_path;
    const enabledCases = normalized.enabled_cases;
    if (
      typeof enabledPath === "string" &&
      enabledPath.length > 0 &&
      (!Array.isArray(enabledCases) || enabledCases.length === 0)
    ) {
      normalized.enabled_cases = [
        { match: { eq: true }, enabled: true },
        { match: { eq: false }, enabled: false },
      ];
    }
  }
  const current = selected.value[field];
  if (sameJson(current, normalized)) return;
  const component = selected.value;
  draft.value = {
    ...draft.value,
    components: draft.value.components.map((item) => {
      if (item.id !== component.id) return item;
      const next = { ...item };
      if (normalized === undefined) delete next[field];
      else next[field] = normalized;
      return next;
    }),
  };
  commitDraft();
}

function onJsonInput(field: SectionKey, event: Event): void {
  jsonTexts[sectionKey(field)] = (event.target as HTMLTextAreaElement).value;
}

function applyJson(field: SectionKey): void {
  if (!selected.value) return;
  const key = sectionKey(field);
  const raw = jsonTexts[key] ?? "";
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    editor.error = `${field} JSON 解析失败`;
    return;
  }
  if (parsed === null) {
    if (bindingOptional.value && field === "binding") {
      setSection(field, undefined);
      editor.error = null;
    } else {
      editor.error = `${field} 不能为 null`;
    }
    return;
  }
  if (!isPlainObject(parsed)) {
    editor.error = `${field} 必须是 JSON 对象或 null`;
    return;
  }
  setSection(field, parsed as JsonObject);
}

const configSchema = computed<Schema>(() =>
  selectedManifest.value ? DEFS[selectedManifest.value.configDef] ?? {} : {},
);

const actionSchema = computed<Schema>(() => {
  const id = selected.value?.component;
  if (id === "tap" || id === "hold") return DEFS.actionSingle ?? {};
  if (id === "timed_hold") return DEFS.actionTimedHold ?? {};
  if (id === "confirm") return DEFS.actionConfirm ?? {};
  if (id === "switch") return DEFS.actionSwitch ?? {};
  return {};
});

const bindingSchema = computed<Schema>(() => {
  const id = selected.value?.component;
  if (id === "title" || id === "text") return DEFS.pathBinding ?? {};
  if (id === "lamp") return DEFS.lampBinding ?? {};
  if (id === "switch") {
    return hasSplitAvailability.value ? DEFS.switchBindingSplit ?? {} : DEFS.switchBindingSingle ?? {};
  }
  if (isNonSwitchInput.value) {
    return hasSplitAvailability.value ? DEFS.inputBindingSplit ?? {} : DEFS.inputBindingSingle ?? {};
  }
  return DEFS.pathBinding ?? {};
});

function toggleBindingEnabled(event: Event): void {
  const component = selected.value;
  if (!component) return;
  const enabled = (event.target as HTMLInputElement).checked;
  if (enabled) setSection("binding", bindingDefault(component.component));
  else setSection("binding", undefined);
}

function toggleSplitAvailability(event: Event): void {
  const component = selected.value;
  if (!component) return;
  const enabled = (event.target as HTMLInputElement).checked;
  const current = isPlainObject(component.binding) ? clone(component.binding) : {};
  const cases = Array.isArray(current.cases)
    ? current.cases.map((item) => {
        if (!isPlainObject(item)) return item;
        const copy = { ...item };
        delete copy.enabled;
        delete copy.available;
        return copy;
      })
    : current.cases;
  const fallback = isPlainObject(current.default) ? clone(current.default) : undefined;
  if (fallback) {
    delete fallback.enabled;
    delete fallback.available;
    if (Object.keys(fallback).length === 0) {
      delete (current as Record<string, unknown>).default;
    }
  }
  if (enabled) {
    const next: JsonObject = {
      path: current.path,
      cases,
      ...(fallback !== undefined && Object.keys(fallback).length > 0 ? { default: fallback } : {}),
      enabled_path: "vehicle.flight.settings.ifcs_coupled.enabled",
      enabled_cases: [
        { match: { eq: true }, enabled: true },
        { match: { eq: false }, enabled: false },
      ],
    } as JsonObject;
    setSection("binding", next);
    return;
  }
  const next: JsonObject = {
    path: current.path,
    cases,
    ...(fallback !== undefined && Object.keys(fallback).length > 0 ? { default: fallback } : {}),
  } as JsonObject;
  setSection("binding", next);
}

function addComponent(): void {
  const id = editor.addComponent(newComponentId.value);
  if (id !== null) draft.value = clone(presetStore.preset);
}

function removeSelected(): void {
  if (!selected.value) return;
  editor.removeComponent(selected.value.id);
}

function moveLayer(direction: "up" | "down"): void {
  if (!selected.value) return;
  editor.moveComponentLayer(selected.value.id, direction);
}

const selectedIndex = computed(() => {
  if (!selected.value) return -1;
  return draft.value.components.findIndex((item) => item.id === selected.value?.id);
});
</script>

<template>
  <aside class="editor-drawer" aria-label="编辑面板">
    <header class="editor-drawer__header">
      <h2>编辑模式</h2>
      <div class="editor-drawer__actions">
        <button
          type="button"
          class="editor-drawer__button"
          :disabled="!editor.canUndo"
          @click="editor.undo()"
        >
          撤销
        </button>
        <button
          type="button"
          class="editor-drawer__button"
          :disabled="!editor.canRedo"
          @click="editor.redo()"
        >
          重做
        </button>
        <button type="button" class="editor-drawer__button" @click="editor.setEditing(false)">
          完成
        </button>
      </div>
    </header>
    <p v-if="editor.error" class="editor-drawer__error" role="alert">{{ editor.error }}</p>
    <p class="editor-drawer__hint">拖动组件移动位置，拖动右下角手柄调整大小；修改即时保存。</p>

    <section class="editor-drawer__section">
      <h3>添加组件</h3>
      <div class="editor-drawer__row">
        <select v-model="newComponentId" class="editor-drawer__input" aria-label="组件类型">
          <option v-for="manifest in manifests" :key="manifest.id" :value="manifest.id">
            {{ manifest.title }}（{{ manifest.id }}）
          </option>
        </select>
        <button type="button" class="editor-drawer__button" @click="addComponent">添加</button>
      </div>
      <div v-if="newComponentCatalog" class="editor-drawer__tip" data-testid="component-add-tip">
        <p class="editor-drawer__tip-title">
          {{ newComponentCatalog.title }} · {{ newComponentCatalog.summary }}
        </p>
        <p class="editor-drawer__hint">
          适合：{{ newComponentCatalog.use_when.join("；") }}
        </p>
        <p class="editor-drawer__hint">
          不适合：{{ newComponentCatalog.avoid_when.join("；") }}
        </p>
      </div>
    </section>

    <section class="editor-drawer__section">
      <h3>预设</h3>
      <label class="editor-drawer__field">
        <span>名称</span>
        <input
          v-model="draft.name"
          class="editor-drawer__input"
          type="text"
          @change="commitDraft"
        />
      </label>
      <label class="editor-drawer__field">
        <span>说明</span>
        <input
          v-model="draft.description"
          class="editor-drawer__input"
          type="text"
          @change="commitDraft"
        />
      </label>
      <label class="editor-drawer__field">
        <span>上下文</span>
        <select
          class="editor-drawer__input"
          :value="draft.context_id ?? ''"
          @change="onContextChange"
        >
          <option value="">手动页面（不绑定上下文）</option>
          <option v-for="option in contextOptions()" :key="option.id" :value="option.id">
            {{ option.label }}（{{ option.id }}）
          </option>
        </select>
      </label>
      <div class="editor-drawer__row">
        <label class="editor-drawer__check">
          <input v-model="draft.style.border" type="checkbox" @change="commitDraft" />
          外边框
        </label>
        <label class="editor-drawer__check">
          <input v-model="draft.style.background" type="checkbox" @change="commitDraft" />
          组件背景
        </label>
      </div>
      <div class="editor-drawer__row editor-drawer__row--grid">
        <label class="editor-drawer__field">
          <span>列数</span>
          <input
            class="editor-drawer__input"
            type="number"
            min="1"
            :value="draft.layout.columns"
            @change="updateLayoutField('columns', $event)"
          />
        </label>
        <label class="editor-drawer__field">
          <span>行数</span>
          <input
            class="editor-drawer__input"
            type="number"
            min="1"
            :value="draft.layout.rows"
            @change="updateLayoutField('rows', $event)"
          />
        </label>
        <label class="editor-drawer__field">
          <span>格子边长</span>
          <input
            class="editor-drawer__input"
            type="number"
            min="1"
            :value="draft.layout.cell_size"
            @change="updateLayoutField('cell_size', $event)"
          />
        </label>
      </div>
    </section>

    <section v-if="selected && selectedManifest" class="editor-drawer__section">
      <div class="editor-drawer__section-head">
        <h3>组件：{{ selected.id }}</h3>
        <div class="editor-drawer__actions">
          <button
            type="button"
            class="editor-drawer__button"
            :disabled="selectedIndex <= 0"
            @click="moveLayer('down')"
          >
            下移
          </button>
          <button
            type="button"
            class="editor-drawer__button"
            :disabled="selectedIndex < 0 || selectedIndex >= draft.components.length - 1"
            @click="moveLayer('up')"
          >
            上移
          </button>
          <button type="button" class="editor-drawer__button" @click="removeSelected">
            删除
          </button>
        </div>
      </div>
      <p class="editor-drawer__hint">
        类型：{{ selectedManifest.title }}（{{ selected.component }}@{{ selected.component_version }}）
      </p>
      <p v-if="selectedCatalog" class="editor-drawer__hint">{{ selectedCatalog.summary }}</p>

      <div class="editor-drawer__row editor-drawer__row--grid">
        <label class="editor-drawer__field">
          <span>X</span>
          <input
            class="editor-drawer__input"
            aria-label="组件 X 位置"
            type="number"
            min="0"
            :value="selected.placement.x"
            @change="updatePlacementField('x', $event)"
          />
        </label>
        <label class="editor-drawer__field">
          <span>Y</span>
          <input
            class="editor-drawer__input"
            aria-label="组件 Y 位置"
            type="number"
            min="0"
            :value="selected.placement.y"
            @change="updatePlacementField('y', $event)"
          />
        </label>
        <label class="editor-drawer__field">
          <span>宽 (格)</span>
          <input
            class="editor-drawer__input"
            aria-label="组件宽（格）"
            type="number"
            min="1"
            :value="selected.placement.w"
            @change="updatePlacementField('w', $event)"
          />
        </label>
        <label class="editor-drawer__field">
          <span>高 (格)</span>
          <input
            class="editor-drawer__input"
            aria-label="组件高（格）"
            type="number"
            min="1"
            :value="selected.placement.h"
            @change="updatePlacementField('h', $event)"
          />
        </label>
      </div>

      <div v-if="supportsBinding" class="editor-drawer__subsection">
        <div class="editor-drawer__row">
          <label v-if="bindingOptional" class="editor-drawer__check">
            <input
              type="checkbox"
              :checked="hasBinding"
              @change="toggleBindingEnabled"
            />
            启用状态绑定
          </label>
          <label v-if="isInput && hasBinding" class="editor-drawer__check">
            <input
              type="checkbox"
              :checked="hasSplitAvailability"
              @change="toggleSplitAvailability"
            />
            独立可用性路径（enabled_path / enabled_cases）
          </label>
        </div>
      </div>

      <div class="editor-drawer__subsection">
        <div class="editor-drawer__row editor-drawer__subsection-head">
          <h4>config</h4>
          <button
            type="button"
            class="editor-drawer__button"
            @click="toggleJsonMode('config')"
          >
            {{ isJsonMode('config') ? "表单" : "JSON" }}
          </button>
        </div>
        <textarea
          v-if="isJsonMode('config')"
          class="editor-drawer__json"
          :value="jsonTexts[sectionKey('config')] ?? JSON.stringify(sectionValue('config') ?? null, null, 2)"
          rows="10"
          @input="onJsonInput('config', $event)"
          @change="applyJson('config')"
        />
        <SchemaForm
          v-else
          :schema="configSchema"
          :model-value="sectionValue('config') ?? {}"
          :help="selectedCatalog?.config"
          @update:model-value="setSection('config', $event)"
        />
      </div>

      <div v-if="supportsBinding && hasBinding" class="editor-drawer__subsection">
        <div class="editor-drawer__row editor-drawer__subsection-head">
          <h4>binding</h4>
          <button
            type="button"
            class="editor-drawer__button"
            @click="toggleJsonMode('binding')"
          >
            {{ isJsonMode('binding') ? "表单" : "JSON" }}
          </button>
        </div>
        <textarea
          v-if="isJsonMode('binding')"
          class="editor-drawer__json"
          :value="jsonTexts[sectionKey('binding')] ?? JSON.stringify(sectionValue('binding') ?? null, null, 2)"
          rows="12"
          @input="onJsonInput('binding', $event)"
          @change="applyJson('binding')"
        />
        <details v-if="selectedCatalog?.binding" class="editor-drawer__help">
          <summary>binding 说明</summary>
          <p>{{ selectedCatalog.binding }}</p>
        </details>
        <SchemaForm
          v-if="!isJsonMode('binding')"
          :schema="bindingSchema"
          :model-value="sectionValue('binding') ?? {}"
          :help="GLOBAL_FIELD_HELP"
          :path-picker="true"
          :current-state="normalized.state"
          @update:model-value="setSection('binding', $event)"
        />
      </div>

      <div v-if="isInput" class="editor-drawer__subsection">
        <div class="editor-drawer__row editor-drawer__subsection-head">
          <h4>action</h4>
          <button
            type="button"
            class="editor-drawer__button"
            @click="toggleJsonMode('action')"
          >
            {{ isJsonMode('action') ? "表单" : "JSON" }}
          </button>
        </div>
        <textarea
          v-if="isJsonMode('action')"
          class="editor-drawer__json"
          :value="jsonTexts[sectionKey('action')] ?? JSON.stringify(sectionValue('action') ?? null, null, 2)"
          rows="8"
          @input="onJsonInput('action', $event)"
          @change="applyJson('action')"
        />
        <details v-if="selectedCatalog?.action" class="editor-drawer__help">
          <summary>action 说明</summary>
          <p>{{ selectedCatalog.action }}</p>
        </details>
        <SchemaForm
          v-if="!isJsonMode('action')"
          :schema="actionSchema"
          :model-value="sectionValue('action') ?? {}"
          :help="GLOBAL_FIELD_HELP"
          @update:model-value="setSection('action', $event)"
        />
      </div>
    </section>
  </aside>
</template>

<style scoped>
.editor-drawer {
  flex: none;
  width: min(420px, 100vw);
  padding: 12px;
  overflow-y: auto;
  border-left: 1px solid var(--sc-border);
  background: var(--sc-surface);
  color: var(--sc-text);
}

.editor-drawer__header,
.editor-drawer__section-head,
.editor-drawer__subsection-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.editor-drawer__header h2,
.editor-drawer__section h3,
.editor-drawer__subsection h4 {
  margin: 0;
}

.editor-drawer__header h2 {
  font-size: 0.95rem;
}

.editor-drawer__section {
  margin-top: 16px;
  padding-top: 12px;
  border-top: 1px solid var(--sc-border);
}

.editor-drawer__subsection {
  margin-top: 12px;
}

.editor-drawer__subsection-head {
  margin-bottom: 6px;
}

.editor-drawer__subsection h4 {
  color: var(--sc-base);
  font-size: 0.82rem;
}

.editor-drawer__section h3 {
  margin-bottom: 8px;
  color: var(--sc-muted);
  font-size: 0.82rem;
}

.editor-drawer__actions,
.editor-drawer__row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.editor-drawer__row--grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  margin-top: 8px;
}

.editor-drawer__field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-bottom: 8px;
  color: var(--sc-muted);
  font-size: 0.76rem;
}

.editor-drawer__check {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--sc-text);
  font-size: 0.78rem;
}

.editor-drawer__input,
.editor-drawer__json {
  width: 100%;
  min-width: 0;
  padding: 4px 6px;
  border: 1px solid var(--sc-border);
  background: var(--sc-bg);
  color: var(--sc-text);
  font: inherit;
  font-size: 0.82rem;
}

.editor-drawer__json {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 0.74rem;
  resize: vertical;
}

.editor-drawer__button {
  padding: 4px 10px;
  border: 1px solid var(--sc-border);
  background: var(--sc-bg);
  color: var(--sc-text);
  font: inherit;
  font-size: 0.78rem;
  cursor: pointer;
}

.editor-drawer__button:hover:not(:disabled) {
  border-color: var(--sc-base);
}

.editor-drawer__button:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.editor-drawer__hint {
  margin: 6px 0 0;
  color: var(--sc-muted);
  font-size: 0.74rem;
}

.editor-drawer__error {
  margin: 8px 0 0;
  color: var(--sc-critical);
  font-size: 0.78rem;
}

.editor-drawer__tip {
  margin-top: 8px;
  padding: 8px;
  border: 1px solid var(--sc-border);
  background: color-mix(in srgb, var(--sc-bg) 70%, var(--sc-surface) 30%);
}

.editor-drawer__tip-title {
  margin: 0;
  color: var(--sc-text);
  font-size: 0.78rem;
  font-weight: 600;
}

.editor-drawer__tip p {
  margin: 4px 0 0;
}

.editor-drawer__help {
  margin-bottom: 8px;
  color: var(--sc-muted);
  font-size: 0.74rem;
}

.editor-drawer__help summary {
  cursor: pointer;
}

.editor-drawer__help p {
  margin: 4px 0 0;
  line-height: 1.5;
}
</style>
