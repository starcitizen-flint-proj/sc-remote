<script setup lang="ts">
import { computed, ref, watch } from "vue";

import {
  getStatePath,
  listCuratedStatePaths,
  type PathValueType,
  type StatePathEntry,
} from "../catalog/pathCatalog";
import type { JsonValue } from "../contracts";
import { resolvePath } from "../presets/path";

const props = defineProps<{
  modelValue: unknown;
  required?: boolean;
  currentState?: JsonValue | null;
}>();

const emit = defineEmits<{
  "update:modelValue": [value: unknown];
}>();

const VALUE_TYPE_LABELS: Record<PathValueType, string> = {
  number: "数值",
  integer: "整数",
  boolean: "布尔",
  string: "文本",
  enum: "枚举",
  "integer-string": "整数文本",
  timestamp: "时间",
  array: "数组",
  object: "对象",
  map: "映射",
  unknown: "未知",
};

const DOMAIN_LABELS: Record<string, string> = {
  game: "游戏",
  vehicle: "载具",
  actor: "角色",
  weapons: "武器",
  turret: "炮塔",
  force_feedback: "力反馈",
};

const query = ref("");

const pathValue = computed(() => (typeof props.modelValue === "string" ? props.modelValue : ""));
const text = ref(pathValue.value);
const selectValue = ref(pathValue.value);
const inputFocused = ref(false);

watch(pathValue, (value) => {
  selectValue.value = value;
  if (!inputFocused.value) text.value = value;
});

const entry = computed<StatePathEntry | undefined>(() =>
  pathValue.value ? getStatePath(pathValue.value) : undefined,
);

const curatedPaths = computed(() =>
  [...listCuratedStatePaths()].sort((left, right) =>
    (left.label ?? left.path).localeCompare(right.label ?? right.path, "zh-CN"),
  ),
);

const filteredPaths = computed(() => {
  const term = query.value.trim().toLowerCase();
  if (!term) return curatedPaths.value;
  return curatedPaths.value.filter((item) => {
    const haystack = [
      item.path,
      item.label ?? "",
      item.summary ?? "",
      item.unit ?? "",
      ...(item.contexts ?? []),
      ...Object.values(item.enum_meanings ?? {}),
    ]
      .join(" ")
      .toLowerCase();
    return haystack.includes(term);
  });
});

const typeLine = computed(() => {
  const current = entry.value;
  if (!current) return "";
  const parts = [
    current.label ?? "（未标注语义）",
    VALUE_TYPE_LABELS[current.value_type] ?? current.value_type,
  ];
  if (current.unit) parts.push(current.unit);
  if (current.presence === "optional") parts.push("可选字段");
  return parts.join(" · ");
});

const domainLabel = computed(() => {
  const root = pathValue.value.split(".")[0] ?? "";
  return DOMAIN_LABELS[root] ?? root;
});

const currentValueText = computed(() => {
  if (!pathValue.value) return "";
  if (props.currentState === null || props.currentState === undefined) {
    return "当前值：—（未连接或无状态）";
  }
  const value = resolvePath(props.currentState, pathValue.value);
  if (value === undefined) return "当前值：缺失";
  let text: string;
  if (typeof value === "string") {
    const meaning = entry.value?.enum_meanings?.[value];
    text = meaning ? `${value}（${meaning}）` : value;
  } else if (typeof value === "number" || typeof value === "boolean") {
    text = String(value);
  } else {
    text = JSON.stringify(value);
    if (text.length > 80) text = `${text.slice(0, 77)}...`;
  }
  return `当前值：${text}`;
});

function emitPath(value: string): void {
  const trimmed = value.trim();
  if (trimmed === "") {
    emit("update:modelValue", props.required ? "" : undefined);
    return;
  }
  emit("update:modelValue", trimmed);
}

function onTextInput(event: Event): void {
  text.value = (event.target as HTMLInputElement).value;
}

function onTextChange(event: Event): void {
  text.value = (event.target as HTMLInputElement).value;
  emitPath(text.value);
}

function onFocus(): void {
  inputFocused.value = true;
}

function onBlur(): void {
  inputFocused.value = false;
  text.value = pathValue.value;
}

function stageOption(event: Event): void {
  const target = event.target as HTMLElement | null;
  if (target?.tagName === "OPTION") {
    selectValue.value = (target as HTMLOptionElement).value;
  }
}

function onPick(event: Event): void {
  const value = (event.target as HTMLSelectElement).value;
  selectValue.value = value;
  text.value = value;
  emitPath(value);
}
</script>

<template>
  <div class="path-picker">
    <input
      class="schema-form__input path-picker__input"
      type="text"
      :value="text"
      placeholder="例如 vehicle.flight.instruments.speed"
      aria-label="状态路径"
      @input="onTextInput"
      @change="onTextChange"
      @focus="onFocus"
      @blur="onBlur"
    />

    <div v-if="pathValue" class="path-picker__info">
      <p v-if="entry" class="path-picker__meta">{{ typeLine }}</p>
      <p v-else class="path-picker__warn">
        该路径未出现在状态路径目录中（保存时只告警，不阻断；通常是拼写错误或未来字段）。
      </p>
      <p v-if="entry?.summary" class="path-picker__summary">{{ entry.summary }}</p>
      <p v-if="currentValueText" class="path-picker__current">{{ currentValueText }}</p>
      <p v-if="entry?.contexts?.length" class="path-picker__contexts">
        相关上下文：{{ entry.contexts.join("、") }}
      </p>
      <ul v-if="entry?.notes?.length" class="path-picker__notes">
        <li v-for="note in entry.notes" :key="note">{{ note }}</li>
      </ul>
    </div>

    <details class="path-picker__picker">
      <summary>从状态路径目录选择（{{ curatedPaths.length }} 条已标注）</summary>
      <input
        v-model="query"
        class="schema-form__input path-picker__search"
        type="search"
        placeholder="搜索中文标签、路径、单位或上下文"
        aria-label="搜索状态路径"
      />
      <select
        class="schema-form__input path-picker__select"
        size="8"
        :value="selectValue"
        aria-label="选择状态路径"
        @mousedown="stageOption"
        @input="onPick"
        @change="onPick"
      >
        <option value="">（不选择）</option>
        <option v-for="item in filteredPaths" :key="item.path" :value="item.path">
          {{ item.label }} — {{ item.path }}{{ item.unit ? `（${item.unit}）` : "" }} ·
          {{ VALUE_TYPE_LABELS[item.value_type] }}
        </option>
      </select>
      <p v-if="filteredPaths.length === 0" class="path-picker__empty">没有匹配的路径</p>
      <p v-else class="path-picker__domain">
        共 {{ filteredPaths.length }} 条<template v-if="domainLabel">，当前路径领域：{{ domainLabel }}</template>
      </p>
    </details>
  </div>
</template>

<style scoped>
.path-picker {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.path-picker__info {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 6px 8px;
  border: 1px solid var(--sc-border);
  background: color-mix(in srgb, var(--sc-bg) 70%, var(--sc-surface) 30%);
  font-size: 0.74rem;
}

.path-picker__info p {
  margin: 0;
}

.path-picker__meta {
  color: var(--sc-text);
  font-weight: 600;
}

.path-picker__summary,
.path-picker__current,
.path-picker__contexts {
  color: var(--sc-muted);
}

.path-picker__warn {
  color: var(--sc-moderate, var(--sc-critical));
}

.path-picker__notes {
  margin: 2px 0 0;
  padding-left: 16px;
  color: var(--sc-muted);
}

.path-picker__picker summary {
  color: var(--sc-muted);
  font-size: 0.74rem;
  cursor: pointer;
}

.path-picker__picker[open] {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.path-picker__select {
  padding: 2px;
}

.path-picker__empty,
.path-picker__domain {
  margin: 0;
  color: var(--sc-muted);
  font-size: 0.72rem;
}
</style>
