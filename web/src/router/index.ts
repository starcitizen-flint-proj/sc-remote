import { createRouter, createWebHistory } from "vue-router";
import type { RouteRecordRaw } from "vue-router";

import PanelView from "../views/PanelView.vue";

export const routes: RouteRecordRaw[] = [
  {
    path: "/",
    name: "panel",
    component: PanelView,
  },
  {
    path: "/pair",
    name: "pair",
    component: () => import("../views/PairView.vue"),
  },
  {
    path: "/:pathMatch(.*)*",
    redirect: "/",
  },
];

export const router = createRouter({
  history: createWebHistory(),
  routes,
});
