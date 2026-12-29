import Ajv2020 from "ajv/dist/2020.js";
import type { Component } from "vue";

import presetSchema from "../../../contracts/presets/v1/preset.schema.json";
import { type JsonObject, isPlainObject } from "../contracts";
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

/** 代码级扩展组件由渲染器传入的标准属性（与内置组件同一套预设契约）。 */
export interface ExtensionComponentProps {
  config: JsonObject;
  binding: JsonObject;
  action: JsonObject;
  state: JsonObject | null;
  instanceId: string;
  showBackground: boolean;
  outerBorder: boolean;
}

export interface ExtensionValidationInput {
  config: JsonObject;
  binding: JsonObject | undefined;
  action: JsonObject | undefined;
}

export interface ComponentExtension {
  id: string;
  version: number;
  title: string;
  component: Component;
  kind: "display" | "static" | "input";
  supports_action: boolean;
  /** 该组件 config 的独立 JSON Schema（Draft 2020-12，不使用外部 $ref）；缺省不做结构校验。 */
  configSchema?: Record<string, unknown>;
  /** 实例级额外校验（可选），返回错误消息列表；空数组表示通过。 */
  validate?: (input: ExtensionValidationInput) => string[];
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

type ExtensionValidator = (input: ExtensionValidationInput) => string[];

const configValidators = new Map<string, ReturnType<typeof ajv.compile>>();
const instanceValidators = new Map<string, ReturnType<typeof ajv.compile>>();
const customManifests = new Map<string, ComponentManifest>();
const customValidators = new Map<string, ExtensionValidator>();
for (const manifest of manifestList) {
  const key = `${manifest.id}@${manifest.version}`;
  configValidators.set(key, compilePointer(manifest.configDef));
  instanceValidators.set(key, compilePointer(manifest.instanceDef));
}

/**
 * 注册一个代码级扩展组件。扩展组件与内置组件使用同一份组件契约进入预设与渲染链路：
 * - 预设 schema 的 `instUnknown` 分支接受未知组件名（config / binding / action 为对象）；
 * - 组件级字段校验由 `configSchema` 与 `validate` 承担，非法时显示非法配置占位；
 * - 渲染器把 `ExtensionComponentProps` 传给扩展组件，扩展组件不能触发动作，除非其自身实现显式输入交互。
 */
export function registerComponent(extension: ComponentExtension): void {
  const key = `${extension.id}@${extension.version}`;
  if (manifestList.some((manifest) => `${manifest.id}@${manifest.version}` === key)) {
    throw new Error(`不能覆盖内置组件 ${key}`);
  }
  if (customManifests.has(key)) {
    throw new Error(`组件 ${key} 已注册`);
  }
  const manifest: ComponentManifest = {
    id: extension.id,
    version: extension.version,
    title: extension.title,
    component: extension.component,
    kind: extension.kind,
    supports_action: extension.supports_action,
    instanceDef: "",
    configDef: "",
  };
  let configValidator: ReturnType<typeof ajv.compile> | null = null;
  if (extension.configSchema !== undefined) {
    configValidator = ajv.compile(extension.configSchema);
  }
  if (configValidator !== null) configValidators.set(key, configValidator);
  customManifests.set(key, manifest);
  customValidators.set(key, (input) => {
    const errors: string[] = [];
    if (configValidator !== null) {
      if (!configValidator(input.config)) errors.push(...formatErrors(configValidator));
    }
    if (extension.validate !== undefined) errors.push(...extension.validate(input));
    return errors;
  });
}

/** 注销一个扩展组件（主要供测试与按需卸载使用）。 */
export function unregisterComponent(id: string, version: number): boolean {
  const key = `${id}@${version}`;
  if (!customManifests.has(key)) return false;
  customManifests.delete(key);
  customValidators.delete(key);
  configValidators.delete(key);
  return true;
}

export function listCustomComponents(): ComponentManifest[] {
  return [...customManifests.values()];
}

function formatErrors(validator: ReturnType<typeof ajv.compile>): string[] {
  return (validator.errors ?? []).map(
    (error) => `${error.instancePath || "<root>"}: ${error.message ?? error.keyword}`,
  );
}

export function getComponent(id: string, version: number): ComponentManifest | undefined {
  return (
    manifestList.find((manifest) => manifest.id === id && manifest.version === version) ??
    customManifests.get(`${id}@${version}`)
  );
}

export function listComponents(): ComponentManifest[] {
  return [...manifestList];
}

export function validateComponentConfig(manifest: ComponentManifest, config: JsonObject): string[] {
  const key = `${manifest.id}@${manifest.version}`;
  const validator = configValidators.get(key);
  if (!validator) {
    return customManifests.has(key) ? [] : ["缺少组件配置校验器"];
  }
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
  const key = `${manifest.id}@${manifest.version}`;
  const extensionValidator = customValidators.get(key);
  if (extensionValidator !== undefined) {
    if (config !== undefined && !isPlainObject(config)) {
      return { kind: "invalid_config", manifest, errors: ["config 必须是对象"] };
    }
    const errors = extensionValidator({
      config: isPlainObject(config) ? config : {},
      binding,
      action,
    });
    if (errors.length > 0) return { kind: "invalid_config", manifest, errors };
    return { kind: "ok", manifest };
  }
  const validator = instanceValidators.get(key);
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
