import { defineStore } from "pinia";
import { computed, ref } from "vue";

import type { JsonObject } from "../contracts";
import {
  componentSize,
  createComponentInstance,
  findFirstFreeSlot,
} from "../presets/editorDefaults";
import { minInputHeightCells, validatePreset } from "../presets/schema";
import type { ComponentInstance, ComponentPlacement, Preset } from "../presets/types";
import { usePresetStore } from "./preset";

const HISTORY_LIMIT = 100;

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function sameJson(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export const useEditorStore = defineStore("editor", () => {
  const presetStore = usePresetStore();
  const editing = ref(false);
  const selectedId = ref<string | null>(null);
  const error = ref<string | null>(null);
  const history = ref<Preset[]>([]);
  const future = ref<Preset[]>([]);
  const preview = ref<{ id: string; placement: ComponentPlacement } | null>(null);

  const selectedComponent = computed<ComponentInstance | null>(() => {
    if (selectedId.value === null) return null;
    return presetStore.preset.components.find((item) => item.id === selectedId.value) ?? null;
  });
  const canUndo = computed(() => history.value.length > 0);
  const canRedo = computed(() => future.value.length > 0);

  function clearHistory(): void {
    history.value = [];
    future.value = [];
  }

  function setEditing(next: boolean): void {
    editing.value = next;
    selectedId.value = null;
    error.value = null;
    preview.value = null;
    clearHistory();
  }

  function select(id: string | null): void {
    selectedId.value = id;
  }

  function commit(next: Preset, pushHistory = true): boolean {
    const result = validatePreset(next);
    if (!result.ok) {
      error.value = result.errors.join("; ");
      return false;
    }
    const previous = clone(presetStore.preset);
    if (sameJson(previous, result.preset)) {
      error.value = null;
      return true;
    }
    if (!presetStore.setPreset(result.preset)) {
      error.value = presetStore.importError ?? "预设保存失败";
      return false;
    }
    if (pushHistory) {
      history.value.push(previous);
      if (history.value.length > HISTORY_LIMIT) history.value.shift();
      future.value = [];
    }
    error.value = null;
    return true;
  }

  function commitActive(mutate: (preset: Preset) => Preset | void): boolean {
    const draft = clone(presetStore.preset);
    const result = mutate(draft);
    return commit(result ?? draft);
  }

  function undo(): boolean {
    const previous = history.value.pop();
    if (previous === undefined) return false;
    const current = clone(presetStore.preset);
    if (!presetStore.setPreset(previous)) {
      history.value.push(previous);
      error.value = presetStore.importError ?? "撤销失败";
      return false;
    }
    future.value.push(current);
    error.value = null;
    preview.value = null;
    if (selectedId.value !== null && !presetStore.preset.components.some((item) => item.id === selectedId.value)) {
      selectedId.value = null;
    }
    return true;
  }

  function redo(): boolean {
    const next = future.value.pop();
    if (next === undefined) return false;
    const current = clone(presetStore.preset);
    if (!presetStore.setPreset(next)) {
      future.value.push(next);
      error.value = presetStore.importError ?? "重做失败";
      return false;
    }
    history.value.push(current);
    if (history.value.length > HISTORY_LIMIT) history.value.shift();
    error.value = null;
    preview.value = null;
    if (selectedId.value !== null && !presetStore.preset.components.some((item) => item.id === selectedId.value)) {
      selectedId.value = null;
    }
    return true;
  }

  function setPreview(id: string, placement: ComponentPlacement): void {
    preview.value = { id, placement };
  }

  function clearPreview(): void {
    preview.value = null;
  }

  function setComponentPlacement(id: string, placement: ComponentPlacement): boolean {
    return commitActive((preset) => {
      const instance = preset.components.find((item) => item.id === id);
      if (instance) instance.placement = { ...placement };
    });
  }

  function updateComponentField(
    id: string,
    field: "config" | "binding" | "action",
    value: JsonObject | undefined,
  ): boolean {
    return commitActive((preset) => {
      const instance = preset.components.find((item) => item.id === id);
      if (!instance) return;
      if (value === undefined) delete instance[field];
      else instance[field] = value;
    });
  }

  function addComponent(componentId: string): string | null {
    const preset = presetStore.preset;
    const size = { ...componentSize(componentId) };
    size.h = Math.max(size.h, minInputHeightCells(componentId, preset.layout.cell_size));
    const slot = findFirstFreeSlot(
      preset.components,
      preset.layout.columns,
      preset.layout.rows,
      size.w,
      size.h,
    );
    if (slot === null) {
      error.value = "画布没有足够空位，请先扩大网格或移动、删除组件";
      return null;
    }
    const instance = createComponentInstance(
      componentId,
      { x: slot.x, y: slot.y, w: size.w, h: size.h },
      preset,
    );
    const ok = commitActive((draft) => {
      draft.components.push(instance);
    });
    if (!ok) return null;
    selectedId.value = instance.id;
    return instance.id;
  }

  function removeComponent(id: string): boolean {
    const ok = commitActive((preset) => {
      preset.components = preset.components.filter((item) => item.id !== id);
    });
    if (ok && selectedId.value === id) selectedId.value = null;
    return ok;
  }

  function moveComponentLayer(id: string, direction: "up" | "down"): boolean {
    return commitActive((preset) => {
      const index = preset.components.findIndex((item) => item.id === id);
      if (index < 0) return;
      const swapWith = direction === "up" ? index + 1 : index - 1;
      if (swapWith < 0 || swapWith >= preset.components.length) return;
      const target = preset.components[index];
      const other = preset.components[swapWith];
      if (!target || !other) return;
      preset.components[index] = other;
      preset.components[swapWith] = target;
    });
  }

  function updatePresetMetadata(
    mutate: (preset: Preset) => void,
  ): boolean {
    return commitActive((preset) => {
      mutate(preset);
    });
  }

  return {
    editing,
    selectedId,
    selectedComponent,
    error,
    history,
    future,
    preview,
    canUndo,
    canRedo,
    setEditing,
    select,
    commit,
    commitActive,
    undo,
    redo,
    setPreview,
    clearPreview,
    setComponentPlacement,
    updateComponentField,
    addComponent,
    removeComponent,
    moveComponentLayer,
    updatePresetMetadata,
  };
});
