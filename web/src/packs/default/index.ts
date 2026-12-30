import type { Component } from "vue";

import type { ComponentKey } from "../api/types";
import IconView from "./views/IconView.vue";
import LampView from "./views/LampView.vue";
import LineView from "./views/LineView.vue";
import TextView from "./views/TextView.vue";
import TitleView from "./views/TitleView.vue";
import ValueView from "./views/ValueView.vue";

/** 静态内置默认包的只读视图映射；输入视图在 P2 接入。 */
export const DEFAULT_VIEWS: Partial<Record<ComponentKey, Component>> = {
  "title@1": TitleView,
  "text@1": TextView,
  "icon@1": IconView,
  "line@1": LineView,
  "value@1": ValueView,
  "lamp@1": LampView,
};
