<script setup lang="ts">
import { computed, ref, watch } from "vue";

import presetSchema from "../../../contracts/presets/v1/preset.schema.json";
import type { CatalogFieldHelp } from "../catalog/presetCatalog";
import { type JsonValue, isPlainObject } from "../contracts";
import SchemaPathPicker from "./SchemaPathPicker.vue";

type Schema = Record<string, unknown>;

const props = defineProps<{
  schema: Schema;
  modelValue: unknown;
  label?: string;
  required?: boolean;
  help?: Record<string, CatalogFieldHelp>;
  fieldPath?: string;
  pathPicker?: boolean;
  currentState?: JsonValue | null;
}>();

const emit = defineEmits<{
  "update:modelValue": [value: unknown];
}>();

const DEFS = (presetSchema as unknown as { $defs: Record<string, Schema> }).$defs;

const FIELD_LABELS: Record<string, string> = {
  name: "名称",
  description: "说明",
  context_id: "上下文",
  style: "全局外观",
  border: "显示外边框",
  background: "显示组件背景",
  layout: "网格布局",
  columns: "列数",
  rows: "行数",
  cell_size: "格子边长 (px)",
  content: "内容",
  text: "文本",
  label: "标签",
  unit: "单位",
  precision: "小数位",
  multiply: "显示倍率",
  min: "最小值",
  max: "最大值",
  show_percentage: "显示百分比",
  color: "颜色",
  color_range: "配色区间",
  color_range_segmented: "分段使用配色区间",
  reverse: "逆向填充",
  segments: "分段数",
  orientation: "方向",
  window_s: "采样窗口 (秒)",
  align: "对齐",
  scale: "缩放模式",
  scroll: "溢出处理",
  icon: "图标",
  strength: "强度",
  warning_lamp: "警示灯",
  enabled: "启用",
  ranges: "区间列表",
  value: "数值",
  hint: "提示文字",
  path: "状态路径",
  cases: "条件列表",
  default: "默认输出",
  match: "匹配条件",
  eq: "等于",
  in: "属于",
  gte: "大于等于",
  lte: "小于等于",
  state: "状态",
  available: "可用",
  enabled_path: "可用性路径",
  enabled_cases: "可用性条件",
  action_name: "动作名",
  hold_ms: "按住时长 (ms)",
  confirm_window_ms: "确认窗口 (ms)",
  on: "开动作",
  off: "关动作",
};

function resolveRef(schema: Schema, seen: Set<string> = new Set()): Schema {
  const ref = schema.$ref;
  if (typeof ref === "string" && ref.startsWith("#/$defs/")) {
    const name = ref.slice("#/$defs/".length);
    if (!seen.has(name)) {
      const target = DEFS[name];
      if (target) {
        seen.add(name);
        return resolveRef(target, seen);
      }
    }
  }
  return schema;
}

const resolved = computed(() => resolveRef(props.schema));

function typesOf(schema: Schema): string[] {
  const type = schema.type;
  if (typeof type === "string") return [type];
  if (Array.isArray(type)) return type.filter((item): item is string => typeof item === "string");
  if (schema.properties !== undefined) return ["object"];
  if (schema.items !== undefined) return ["array"];
  return [];
}

const typeList = computed(() => typesOf(resolved.value));
const isUnion = computed(() => typeList.value.length > 1);
const kind = computed(() => {
  if (resolved.value.enum !== undefined) return "enum";
  if (isUnion.value) return "union";
  const type = typeList.value[0];
  if (type === "boolean") return "boolean";
  if (type === "integer" || type === "number") return "number";
  if (type === "array") return "array";
  if (type === "object") return "object";
  return "string";
});

const enumValues = computed<unknown[]>(() =>
  Array.isArray(resolved.value.enum) ? resolved.value.enum : [],
);

const isRecord = (value: unknown): value is Record<string, unknown> => isPlainObject(value);

const localText = ref<string | null>(null);
watch(
  () => [props.modelValue, props.schema, props.label] as const,
  () => {
    localText.value = null;
  },
);

const objectValue = computed<Record<string, unknown>>(() =>
  isRecord(props.modelValue) ? props.modelValue : {},
);

const properties = computed(() => {
  const raw = resolved.value.properties;
  if (!isRecord(raw)) return [];
  const required = Array.isArray(resolved.value.required)
    ? (resolved.value.required as unknown[]).filter((item): item is string => typeof item === "string")
    : [];
  return Object.entries(raw as Record<string, Schema>).map(([key, schema]) => ({
    key,
    schema,
    required: required.includes(key),
  }));
});

const arrayValue = computed<unknown[]>(() =>
  Array.isArray(props.modelValue) ? props.modelValue : [],
);

const itemSchema = computed<Schema>(() => {
  const items = resolved.value.items;
  return isRecord(items) ? (items as Schema) : {};
});

function labelFor(key: string): string {
  return FIELD_LABELS[key] ?? key;
}

const currentPath = computed(() => props.fieldPath ?? props.label ?? "");

const fieldHelp = computed<CatalogFieldHelp | undefined>(() => {
  const help = props.help;
  if (!help) return undefined;
  if (props.fieldPath && help[props.fieldPath]) return help[props.fieldPath];
  if (props.label && help[props.label]) return help[props.label];
  return undefined;
});

const displayLabel = computed(() => fieldHelp.value?.title ?? (props.label ? labelFor(props.label) : ""));

const hintText = computed(() => fieldHelp.value?.help ?? schemaDescription(resolved.value));

const exampleText = computed(() => {
  const example = fieldHelp.value?.example;
  if (example === undefined) return "";
  return typeof example === "string" ? example : JSON.stringify(example);
});

const isPathField = computed(
  () => props.pathPicker === true && (props.label === "path" || props.label === "enabled_path"),
);

function childPath(key: string): string {
  return props.fieldPath ? `${props.fieldPath}.${key}` : key;
}

const arrayItemPath = computed(() => `${currentPath.value}[]`);

function updateObjectField(key: string, value: unknown): void {
  const next = { ...objectValue.value };
  if (value === undefined) delete next[key];
  else next[key] = value;
  emit("update:modelValue", next);
}

function updateItem(index: number, value: unknown): void {
  const next = [...arrayValue.value];
  next[index] = value;
  emit("update:modelValue", next);
}

function removeItem(index: number): void {
  const next = [...arrayValue.value];
  next.splice(index, 1);
  emit("update:modelValue", next);
}

function defaultForSchema(raw: Schema, depth = 0): unknown {
  if (depth > 10) return undefined;
  const schema = resolveRef(raw);
  if (schema.const !== undefined) return schema.const;
  if (Array.isArray(schema.enum)) return schema.enum[0];
  const types = typesOf(schema);
  if (types.length > 1) return "";
  const type = types[0] ?? (schema.properties !== undefined ? "object" : undefined);
  if (type === "boolean") return false;
  if (type === "integer" || type === "number") {
    return typeof schema.minimum === "number" ? schema.minimum : 0;
  }
  if (type === "string") return "";
  if (type === "array") return [];
  if (type === "object") {
    const propertiesMap = isRecord(schema.properties)
      ? (schema.properties as Record<string, Schema>)
      : {};
    if (schema.minProperties !== undefined && propertiesMap.eq !== undefined) {
      return { eq: true };
    }
    const required = Array.isArray(schema.required)
      ? (schema.required as string[])
      : [];
    const result: Record<string, unknown> = {};
    for (const key of required) {
      const item = defaultForSchema(propertiesMap[key] ?? {}, depth + 1);
      if (item !== undefined) result[key] = item;
    }
    return result;
  }
  return undefined;
}

function addItem(): void {
  const next = [...arrayValue.value, defaultForSchema(itemSchema.value)];
  emit("update:modelValue", next);
}

function displayValue(value: unknown): string {
  if (value === undefined || value === null) return "";
  return typeof value === "string" ? value : String(value);
}

function onRawInput(event: Event): void {
  localText.value = (event.target as HTMLInputElement).value;
}

function onNumberInput(event: Event): void {
  const raw = (event.target as HTMLInputElement).value;
  localText.value = raw;
  if (raw === "") {
    emit("update:modelValue", undefined);
    return;
  }
  const value = Number(raw);
  if (!Number.isFinite(value)) return;
  emit("update:modelValue", typeList.value.includes("integer") ? Math.round(value) : value);
}

function onTextInput(event: Event): void {
  const raw = (event.target as HTMLInputElement).value;
  localText.value = raw;
  if (raw === "" && !props.required) {
    emit("update:modelValue", undefined);
    return;
  }
  emit("update:modelValue", raw);
}

function onUnionInput(event: Event): void {
  const raw = (event.target as HTMLInputElement).value;
  localText.value = raw;
  if (raw === "") {
    emit("update:modelValue", props.required ? "" : undefined);
    return;
  }
  if (raw === "true") {
    emit("update:modelValue", true);
    return;
  }
  if (raw === "false") {
    emit("update:modelValue", false);
    return;
  }
  const numeric = Number(raw);
  if (raw.trim() !== "" && Number.isFinite(numeric)) {
    emit("update:modelValue", numeric);
    return;
  }
  emit("update:modelValue", raw);
}

function onEnumChange(event: Event): void {
  const raw = (event.target as HTMLSelectElement).value;
  if (raw === "") {
    emit("update:modelValue", undefined);
    return;
  }
  const found = enumValues.value.find((item) => String(item) === raw);
  emit("update:modelValue", found);
}

function schemaDescription(schema: Schema): string {
  return typeof schema.description === "string" ? schema.description : "";
}
</script>

<template>
  <div class="schema-form">
    <!-- 对象 -->
    <template v-if="kind === 'object'">
      <div v-if="label" class="schema-form__section-title">{{ displayLabel }}</div>
      <SchemaForm
        v-for="entry in properties"
        :key="entry.key"
        :schema="entry.schema"
        :model-value="objectValue[entry.key]"
        :label="entry.key"
        :required="entry.required"
        :help="help"
        :field-path="childPath(entry.key)"
        :path-picker="pathPicker"
        :current-state="currentState"
        @update:model-value="updateObjectField(entry.key, $event)"
      />
    </template>

    <!-- 布尔 -->
    <label v-else-if="kind === 'boolean'" class="schema-form__inline">
      <input
        type="checkbox"
        :checked="modelValue === true"
        @change="emit('update:modelValue', ($event.target as HTMLInputElement).checked)"
      />
      <span>{{ label ? displayLabel : "" }}</span>
    </label>

    <!-- 枚举 -->
    <div v-else-if="kind === 'enum'" class="schema-form__field">
      <label v-if="label" class="schema-form__label">
        {{ displayLabel }}<span v-if="required" class="schema-form__required">*</span>
      </label>
      <select class="schema-form__input" :value="displayValue(modelValue)" @change="onEnumChange">
        <option v-if="!required" value="">未设置</option>
        <option v-for="item in enumValues" :key="String(item)" :value="String(item)">
          {{ String(item) }}
        </option>
      </select>
    </div>

    <!-- 布尔/数字/字符串联合标量 -->
    <div v-else-if="kind === 'union'" class="schema-form__field">
      <label v-if="label" class="schema-form__label">
        {{ displayLabel }}<span v-if="required" class="schema-form__required">*</span>
      </label>
      <input
        class="schema-form__input"
        type="text"
        :value="localText ?? displayValue(modelValue)"
        placeholder="true / false / 数字 / 文本"
        @input="onRawInput"
        @change="onUnionInput"
      />
    </div>

    <!-- 数字 -->
    <div v-else-if="kind === 'number'" class="schema-form__field">
      <label v-if="label" class="schema-form__label">
        {{ displayLabel }}<span v-if="required" class="schema-form__required">*</span>
      </label>
      <input
        class="schema-form__input"
        type="number"
        :value="localText ?? displayValue(modelValue)"
        :min="typeof resolved.minimum === 'number' ? resolved.minimum : undefined"
        :max="typeof resolved.maximum === 'number' ? resolved.maximum : undefined"
        :step="typeList.includes('integer') ? 1 : 'any'"
        @input="onRawInput"
        @change="onNumberInput"
      />
    </div>

    <!-- 字符串 -->
    <div v-else-if="kind === 'string'" class="schema-form__field">
      <label v-if="label" class="schema-form__label">
        {{ displayLabel }}<span v-if="required" class="schema-form__required">*</span>
      </label>
      <SchemaPathPicker
        v-if="isPathField"
        :model-value="modelValue"
        :required="required"
        :current-state="currentState"
        @update:model-value="emit('update:modelValue', $event)"
      />
      <input
        v-else
        class="schema-form__input"
        type="text"
        :value="localText ?? displayValue(modelValue)"
        @input="onRawInput"
        @change="onTextInput"
      />
    </div>

    <!-- 数组 -->
    <div v-else-if="kind === 'array'" class="schema-form__field">
      <div v-if="label" class="schema-form__label">{{ displayLabel }}</div>
      <div class="schema-form__array">
        <div v-for="(item, index) in arrayValue" :key="index" class="schema-form__array-item">
          <div class="schema-form__array-head">
            <span>#{{ index + 1 }}</span>
            <button type="button" class="schema-form__mini" @click="removeItem(index)">移除</button>
          </div>
          <SchemaForm
            :schema="itemSchema"
            :model-value="item"
            :help="help"
            :field-path="arrayItemPath"
            :path-picker="pathPicker"
            :current-state="currentState"
            required
            @update:model-value="updateItem(index, $event)"
          />
        </div>
        <button type="button" class="schema-form__mini" @click="addItem">＋ 添加</button>
      </div>
    </div>

    <p v-if="hintText" class="schema-form__hint" :data-help-for="currentPath">
      {{ hintText }}
    </p>
    <p v-if="exampleText" class="schema-form__hint schema-form__example">
      示例：{{ exampleText }}
    </p>
  </div>
</template>

<style scoped>
.schema-form {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}

.schema-form__section-title {
  margin-bottom: 2px;
  color: var(--sc-base);
  font-size: 0.82rem;
  font-weight: 600;
}

.schema-form__label {
  color: var(--sc-muted);
  font-size: 0.78rem;
  word-break: break-word;
}

.schema-form__required {
  margin-left: 2px;
  color: var(--sc-critical);
}

.schema-form__control {
  min-width: 0;
}

.schema-form__field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.schema-form__input {
  width: 100%;
  min-width: 0;
  padding: 4px 6px;
  border: 1px solid var(--sc-border);
  background: var(--sc-bg);
  color: var(--sc-text);
  font: inherit;
  font-size: 0.82rem;
}

.schema-form__inline {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--sc-text);
  font-size: 0.82rem;
}

.schema-form__array {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.schema-form__array-item {
  padding: 8px;
  border: 1px solid var(--sc-border);
  background: color-mix(in srgb, var(--sc-bg) 70%, var(--sc-surface) 30%);
}

.schema-form__array-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 6px;
  color: var(--sc-muted);
  font-size: 0.74rem;
}

.schema-form__mini {
  align-self: flex-start;
  padding: 2px 8px;
  border: 1px solid var(--sc-border);
  background: var(--sc-bg);
  color: var(--sc-text);
  font: inherit;
  font-size: 0.76rem;
  cursor: pointer;
}

.schema-form__mini:hover {
  border-color: var(--sc-base);
}

.schema-form__hint {
  margin: 0;
  color: var(--sc-muted);
  font-size: 0.74rem;
}
</style>
