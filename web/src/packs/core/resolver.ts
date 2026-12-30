import type { Component } from "vue";

import type { ComponentKey } from "../api/types";

export interface ViewLayer {
  readonly name: string;
  readonly views: Partial<Record<ComponentKey, Component>>;
  /** 外部包样式作用域标识，如 `poc-pack@1.0.0`；内置层为空。 */
  readonly scope?: string;
}

export interface ResolvedView {
  readonly component: Component;
  readonly layer: string;
  readonly scope?: string;
}

/**
 * 按键查找的有序视图解析器：首版层列表为「所选外部包（可空）→ 静态内置」，
 * 缺项回退到下一层；产品入口只生成内置层，测试可注入局部映射验证顺序与回退。
 */
export class ViewResolver {
  private readonly layers: readonly ViewLayer[];

  constructor(layers: readonly ViewLayer[]) {
    this.layers = layers;
  }

  resolve(key: ComponentKey): ResolvedView | null {
    for (const layer of this.layers) {
      const component = layer.views[key];
      if (component !== undefined) {
        return layer.scope !== undefined
          ? { component, layer: layer.name, scope: layer.scope }
          : { component, layer: layer.name };
      }
    }
    return null;
  }

  has(key: ComponentKey): boolean {
    return this.resolve(key) !== null;
  }
}
