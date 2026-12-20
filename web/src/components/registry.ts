import Ajv2020 from "ajv/dist/2020.js";
import type { Component } from "vue";

import type { JsonObject, JsonValue } from "../contracts";
import BooleanIndicator from "./BooleanIndicator.vue";
import ProgressBar from "./ProgressBar.vue";
import StatusIndicator from "./StatusIndicator.vue";
import ValueText from "./ValueText.vue";

export type ComponentTone = "neutral" | "ok" | "warn" | "danger";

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

export function resolveComponent(
  component: string,
  version: number,
  config: JsonObject,
): ComponentResolution {
  const manifest = getComponent(component, version);
  if (!manifest) {
    return {
      kind: "missing",
      message: `未注册组件 ${component}@${version}，已显示占位`,
    };
  }
  const errors = validateComponentConfig(manifest, config);
  if (errors.length > 0) {
    return { kind: "invalid_config", manifest, errors };
  }
  return { kind: "ok", manifest };
}
