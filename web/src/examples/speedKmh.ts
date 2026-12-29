import { getComponent, registerComponent } from "../components/registry";
import SpeedKmh from "./SpeedKmh.vue";

const speedKmhConfigSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    label: { type: "string" },
    precision: { type: "integer", minimum: 0, maximum: 2 },
  },
};

/** 注册代码级扩展组件示例 `speed_kmh@1`；重复调用为幂等。 */
export function registerExampleComponents(): void {
  if (getComponent("speed_kmh", 1) !== undefined) return;
  registerComponent({
    id: "speed_kmh",
    version: 1,
    title: "速度（km/h）",
    component: SpeedKmh,
    kind: "display",
    supports_action: false,
    configSchema: speedKmhConfigSchema,
    validate: ({ binding, action }) => {
      const errors: string[] = [];
      if (binding === undefined || typeof binding.path !== "string" || binding.path.length === 0) {
        errors.push("speed_kmh 需要 binding.path");
      }
      if (action !== undefined) errors.push("speed_kmh 不接受 action");
      return errors;
    },
  });
}
