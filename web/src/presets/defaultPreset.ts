import defaultsData from "../../../contracts/presets/v1/defaults.json";
import { validatePreset, validatePresetCollection } from "./schema";
import type { Preset } from "./types";

export interface DefaultPresetEntry {
  id: string;
  preset: Preset;
}

interface DefaultPresetCollectionFile {
  version: number;
  presets: Array<{ id: string; preset: unknown }>;
}

/**
 * 读取契约目录中的正式默认预设集合（`contracts/presets/v1/defaults.json`）。
 * 集合在模块加载时校验，非法数据直接抛错，避免静默回退到半成品预设。
 */
function loadDefaultPresetEntries(): DefaultPresetEntry[] {
  const data = defaultsData as unknown as DefaultPresetCollectionFile;
  if (data.version !== 1) throw new Error(`不支持的默认预设集合版本：${String(data.version)}`);
  const entries: DefaultPresetEntry[] = data.presets.map(({ id, preset }) => {
    const result = validatePreset(preset);
    if (!result.ok) {
      throw new Error(`默认预设 ${id} 无效：${result.errors.join("; ")}`);
    }
    return { id, preset: result.preset };
  });
  const diagnostics = validatePresetCollection(entries.map((entry) => entry.preset));
  const errors = diagnostics.filter((item) => item.severity === "error");
  if (errors.length > 0) {
    throw new Error(`默认预设集合无效：${errors.map((item) => item.message).join("; ")}`);
  }
  return entries;
}

export const defaultPresetEntries: readonly DefaultPresetEntry[] = loadDefaultPresetEntries();

const manualEntry = defaultPresetEntries.find((entry) => entry.preset.context_id === undefined);
if (!manualEntry) throw new Error("默认预设集合缺少未绑定上下文的通用预设");

/** 未匹配上下文时使用的通用只读预设。 */
export const defaultPreset: Preset = manualEntry.preset;
