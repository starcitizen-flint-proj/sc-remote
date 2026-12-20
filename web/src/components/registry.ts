import Ajv2020 from "ajv/dist/2020.js";
import type { Component } from "vue";

import type { JsonObject, JsonValue } from "../contracts";
import type { ActionBinding } from "../presets/types";
import ActionButton from "./ActionButton.vue";
import BooleanIndicator from "./BooleanIndicator.vue";
import ProgressBar from "./ProgressBar.vue";
import StatusIndicator from "./StatusIndicator.vue";
import ValueText from "./ValueText.vue";

export type ComponentTone = "neutral" | "ok" | "warn" | "danger";
export type ActionMode = "tap" | "hold";

export interface DisplayComponentProps {
  config: JsonObject;
  value: JsonValue | undefined;
  stale: boolean;
}

export interface ComponentManifest {
  id: string;
  version: number;
  title: string;
  configSchema: object;
  component: Component;
  supports_action: boolean;
  supported_action_modes: readonly ActionMode[];
}

export type ComponentResolution =
  | { kind: "ok"; manifest: ComponentManifest }
  | { kind: "missing"; message: string }
  | { kind: "invalid_config"; manifest: ComponentManifest; errors: string[] };

const manifestList: ComponentManifest[] = [
  {
    id: "value_text",
    version: 1,
    title: "数值/文本",
    component: ValueText,
    supports_action: false,
    supported_action_modes: [],
    configSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        label: { type: "string", maxLength: 60 },
        unit: { type: "string", maxLength: 16 },
        precision: { type: "integer", minimum: 0, maximum: 6 },
      },
    },
  },
  {
    id: "progress_bar",
    version: 1,
    title: "进度条",
    component: ProgressBar,
    supports_action: false,
    supported_action_modes: [],
    configSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        label: { type: "string", maxLength: 60 },
        min: { type: "number" },
        max: { type: "number" },
      },
    },
  },
  {
    id: "status_indicator",
    version: 1,
    title: "状态指示灯",
    component: StatusIndicator,
    supports_action: false,
    supported_action_modes: [],
    configSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        label: { type: "string", maxLength: 60 },
        mapping: {
          type: "object",
          additionalProperties: {
            type: "object",
            additionalProperties: false,
            required: ["label"],
            properties: {
              label: { type: "string", minLength: 1, maxLength: 60 },
              tone: { enum: ["neutral", "ok", "warn", "danger"] },
            },
          },
        },
      },
    },
  },
  {
    id: "boolean_indicator",
    version: 1,
    title: "布尔/档位指示",
    component: BooleanIndicator,
    supports_action: false,
    supported_action_modes: [],
    configSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        label: { type: "string", maxLength: 60 },
        true_label: { type: "string", maxLength: 60 },
        false_label: { type: "string", maxLength: 60 },
      },
    },
  },
  {
    id: "action_button",
    version: 1,
    title: "显式动作按钮",
    component: ActionButton,
    supports_action: true,
    supported_action_modes: ["tap", "hold"],
    configSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        label: { type: "string", maxLength: 60 },
        description: { type: "string", maxLength: 120 },
      },
    },
  },
];

const ajv = new Ajv2020({ strict: true, ownProperties: true });
const validators = new Map<string, ReturnType<typeof ajv.compile>>();
for (const manifest of manifestList) {
  validators.set(`${manifest.id}@${manifest.version}`, ajv.compile(manifest.configSchema));
}

export function getComponent(id: string, version: number): ComponentManifest | undefined {
  return manifestList.find((manifest) => manifest.id === id && manifest.version === version);
}

export function listComponents(): ComponentManifest[] {
  return [...manifestList];
}

export function validateComponentConfig(
  manifest: ComponentManifest,
  config: JsonObject,
): string[] {
  const validator = validators.get(`${manifest.id}@${manifest.version}`);
  if (!validator) return ["缺少组件配置校验器"];
  if (!validator(config)) {
    return (validator.errors ?? []).map(
      (error) => `${error.instancePath || "<root>"}: ${error.message ?? error.keyword}`,
    );
  }
  if (manifest.id === "progress_bar") {
    const min = typeof config.min === "number" ? config.min : 0;
    const max = typeof config.max === "number" ? config.max : 1;
    if (!(max > min)) return ["进度条 max 必须大于 min"];
  }
  return [];
}

function validateActionBinding(action: ActionBinding): string[] {
  const errors: string[] = [];
  if (!/^[a-z0-9_]{1,80}$/.test(action.action_name)) {
    errors.push("动作名称格式不合法");
  }
  if (action.mode !== "tap" && action.mode !== "hold") {
    errors.push("动作模式必须是 tap 或 hold");
  }
  if (action.mode === "hold") {
    if (
      !Number.isInteger(action.hold_ms) ||
      action.hold_ms === undefined ||
      action.hold_ms < 1 ||
      action.hold_ms > 10000
    ) {
      errors.push("hold 模式需要 1..10000 的 hold_ms");
    }
  } else if (action.hold_ms !== undefined) {
    errors.push("tap 模式不允许 hold_ms");
  }
  if (
    action.confirm_window_ms !== undefined &&
    (!Number.isInteger(action.confirm_window_ms) ||
      action.confirm_window_ms < 0 ||
      action.confirm_window_ms > 10000)
  ) {
    errors.push("confirm_window_ms 必须是 0..10000 的整数");
  }
  return errors;
}

export function resolveComponent(
  component: string,
  version: number,
  config: JsonObject,
  action?: ActionBinding,
): ComponentResolution {
  const manifest = getComponent(component, version);
  if (!manifest) {
    return {
      kind: "missing",
      message: `未注册组件 ${component}@${version}，已显示占位`,
    };
  }
  const errors = validateComponentConfig(manifest, config);
  if (manifest.supports_action) {
    if (action === undefined) {
      errors.push("该组件需要动作绑定");
    } else {
      if (!manifest.supported_action_modes.includes(action.mode)) {
        errors.push(`组件不支持动作模式 ${action.mode}`);
      }
      errors.push(...validateActionBinding(action));
    }
  } else if (action !== undefined) {
    errors.push("该只读组件不支持动作绑定");
  }
  if (errors.length > 0) {
    return { kind: "invalid_config", manifest, errors };
  }
  return { kind: "ok", manifest };
}
