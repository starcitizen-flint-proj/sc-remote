import Ajv2020 from "ajv/dist/2020.js";
import type { Component } from "vue";

import presetSchema from "../../../contracts/presets/v1/preset.schema.json";
import type { JsonObject } from "../contracts";
import {
  UiConfirm,
  UiHold,
  UiIconBlock,
  UiLamp,
  UiLine,
  UiProgressBar,
  UiProgressCircle,
  UiProgressCircleSegmented,
  UiProgressFill,
  UiProgressSegmented,
  UiSwitch,
  UiTap,
  UiText,
  UiTimedHold,
  UiTitle,
  UiTrace,
  UiValue,
} from "../ui";

export interface ComponentManifest {
  id: string;
  version: number;
  title: string;
  component: Component;
  kind: "display" | "static" | "input";
  supports_action: boolean;
  instanceDef: string;
  configDef: string;
}

export type ComponentResolution =
  | { kind: "ok"; manifest: ComponentManifest }
  | { kind: "missing"; message: string }
  | { kind: "invalid_config"; manifest: ComponentManifest; errors: string[] };

const manifestList: ComponentManifest[] = [
  { id: "title", version: 1, title: "标题", component: UiTitle, kind: "static", supports_action: false, instanceDef: "instTitle", configDef: "titleConfig" },
  { id: "text", version: 1, title: "文本", component: UiText, kind: "static", supports_action: false, instanceDef: "instText", configDef: "textConfig" },
  { id: "icon", version: 1, title: "图标", component: UiIconBlock, kind: "static", supports_action: false, instanceDef: "instIcon", configDef: "iconConfig" },
  { id: "line", version: 1, title: "分隔线", component: UiLine, kind: "static", supports_action: false, instanceDef: "instLine", configDef: "lineConfig" },
  { id: "value", version: 1, title: "数值", component: UiValue, kind: "display", supports_action: false, instanceDef: "instValue", configDef: "valueConfig" },
  { id: "progress_bar", version: 1, title: "连续进度条", component: UiProgressBar, kind: "display", supports_action: false, instanceDef: "instProgressBar", configDef: "progressBarConfig" },
  { id: "progress_segmented", version: 1, title: "分段进度条", component: UiProgressSegmented, kind: "display", supports_action: false, instanceDef: "instProgressSegmented", configDef: "progressSegmentedConfig" },
  { id: "progress_fill", version: 1, title: "填充条", component: UiProgressFill, kind: "display", supports_action: false, instanceDef: "instProgressFill", configDef: "progressFillConfig" },
  { id: "progress_circle", version: 1, title: "环形进度条", component: UiProgressCircle, kind: "display", supports_action: false, instanceDef: "instProgressCircle", configDef: "progressCircleConfig" },
  { id: "progress_circle_segmented", version: 1, title: "分段环形进度条", component: UiProgressCircleSegmented, kind: "display", supports_action: false, instanceDef: "instProgressCircleSegmented", configDef: "progressCircleSegmentedConfig" },
  { id: "trace", version: 1, title: "趋势曲线", component: UiTrace, kind: "display", supports_action: false, instanceDef: "instTrace", configDef: "traceConfig" },
  { id: "lamp", version: 1, title: "状态灯", component: UiLamp, kind: "display", supports_action: false, instanceDef: "instLamp", configDef: "lampConfig" },
  { id: "tap", version: 1, title: "点按按钮", component: UiTap, kind: "input", supports_action: true, instanceDef: "instTap", configDef: "inputConfig" },
  { id: "hold", version: 1, title: "长按按钮", component: UiHold, kind: "input", supports_action: true, instanceDef: "instHold", configDef: "inputConfig" },
  { id: "timed_hold", version: 1, title: "定时自锁按钮", component: UiTimedHold, kind: "input", supports_action: true, instanceDef: "instTimedHold", configDef: "inputConfig" },
  { id: "confirm", version: 1, title: "确认按钮", component: UiConfirm, kind: "input", supports_action: true, instanceDef: "instConfirm", configDef: "inputConfig" },
  { id: "switch", version: 1, title: "开关", component: UiSwitch, kind: "input", supports_action: true, instanceDef: "instSwitch", configDef: "switchConfig" },
];

const ajv = new Ajv2020({ strict: true, allowUnionTypes: true, ownProperties: true });
ajv.addSchema(presetSchema);
const schemaId = presetSchema.$id;

function compilePointer(defName: string): ReturnType<typeof ajv.compile> {
  const key = `${schemaId}#/$defs/${defName}`;
  const validator = ajv.getSchema(key);
  if (!validator) throw new Error(`缺少 schema 定义：${defName}`);
  return validator;
}

const configValidators = new Map<string, ReturnType<typeof ajv.compile>>();
const instanceValidators = new Map<string, ReturnType<typeof ajv.compile>>();
for (const manifest of manifestList) {
  const key = `${manifest.id}@${manifest.version}`;
  configValidators.set(key, compilePointer(manifest.configDef));
  instanceValidators.set(key, compilePointer(manifest.instanceDef));
}

function formatErrors(validator: ReturnType<typeof ajv.compile>): string[] {
  return (validator.errors ?? []).map(
    (error) => `${error.instancePath || "<root>"}: ${error.message ?? error.keyword}`,
  );
}

export function getComponent(id: string, version: number): ComponentManifest | undefined {
  return manifestList.find((manifest) => manifest.id === id && manifest.version === version);
}

export function listComponents(): ComponentManifest[] {
  return [...manifestList];
}

export function validateComponentConfig(manifest: ComponentManifest, config: JsonObject): string[] {
  const validator = configValidators.get(`${manifest.id}@${manifest.version}`);
  if (!validator) return ["缺少组件配置校验器"];
  return validator(config) ? [] : formatErrors(validator);
}

export function resolveComponent(
  component: string,
  version: number,
  config: JsonObject | undefined,
  binding?: JsonObject,
  action?: JsonObject,
): ComponentResolution {
  const manifest = getComponent(component, version);
  if (!manifest) {
    return { kind: "missing", message: `未注册组件 ${component}@${version}` };
  }
  const validator = instanceValidators.get(`${manifest.id}@${manifest.version}`);
  if (!validator) {
    return { kind: "invalid_config", manifest, errors: ["缺少组件实例校验器"] };
  }
  const instance: Record<string, unknown> = {
    id: "instance",
    component,
    component_version: version,
    placement: { x: 0, y: 0, w: 1, h: 1 },
  };
  if (config !== undefined) instance.config = config;
  if (binding !== undefined) instance.binding = binding;
  if (action !== undefined) instance.action = action;
  if (!validator(instance)) {
    return { kind: "invalid_config", manifest, errors: formatErrors(validator) };
  }
  return { kind: "ok", manifest };
}
