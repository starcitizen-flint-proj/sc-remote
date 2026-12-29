// @vitest-environment happy-dom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { nextTick } from "vue";
import { describe, expect, it, vi } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";

import App from "../src/App.vue";
import type { SessionStateMessage } from "../src/contracts";
import { routes } from "../src/router";
import { useSessionStore } from "../src/stores/session";
import { DEFAULT_THEME_SLOTS } from "../src/themes/baseline";

class FakeWebSocket {
  onopen: ((event: Event) => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onclose: ((event: CloseEvent) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  send(): void {}
  close(): void {}
}

function sessionMessage(): SessionStateMessage {
  return {
    schema_version: 2,
    type: "session.state",
    session: {
      permission: "viewer",
      state: "active",
      issued_at: "2026-12-20T00:00:00.000Z",
      expires_at: "2026-12-20T08:00:00.000Z",
    },
  };
}

function setViewport(width: number, height: number): void {
  Object.defineProperty(window, "innerWidth", { configurable: true, value: width });
  Object.defineProperty(window, "innerHeight", { configurable: true, value: height });
}

async function mountPanel() {
  vi.stubGlobal("WebSocket", FakeWebSocket);
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async () =>
        ({
          ok: true,
          status: 200,
          json: async () => ({
            default: "DEFAULT",
            themes: [{ id: "DEFAULT", slots: DEFAULT_THEME_SLOTS, source: "builtin" }],
            manufacturer_themes: {},
          }),
        }) as Response,
    ),
  );
  const pinia = createPinia();
  setActivePinia(pinia);
  const session = useSessionStore();
  session.setSession(sessionMessage().session);
  const router = createRouter({ history: createMemoryHistory(), routes });
  await router.push("/");
  await router.isReady();
  return mount(App, { global: { plugins: [pinia, router] } });
}

describe("常驻栏自适应布局", () => {
  it("宽屏使用左侧竖栏，转为竖屏后切回顶部横栏并更新外壳", async () => {
    const originalWidth = window.innerWidth;
    const originalHeight = window.innerHeight;
    try {
      setViewport(1600, 900);
      const wrapper = await mountPanel();
      await flushPromises();

      const main = wrapper.find("main");
      expect(main.attributes("data-rail-placement")).toBe("left");
      expect(main.classes()).toContain("panel-shell--rail-left");
      const rail = wrapper.find(".panel-rail");
      expect(rail.classes()).toContain("panel-rail--left");
      expect(rail.attributes("data-rail-placement")).toBe("left");
      // 左侧竖栏用图标与短标签呈现状态/权限/上下文。
      expect(wrapper.find(".panel-rail__permission").attributes("title")).toBe("只读权限");
      expect(wrapper.find(".panel-rail__permission").text()).toContain("只读");
      expect(wrapper.find(".panel-rail__connection .ui-icon").attributes("data-icon")).toMatch(
        /^(wifi|wifi-off|loader-circle)$/,
      );
      expect(wrapper.find("button[aria-label='钉住']").exists()).toBe(true);
      expect(wrapper.find("button[aria-label='编辑布局']").exists()).toBe(true);
      expect(wrapper.find("button[aria-label='设置']").exists()).toBe(true);
      const context = wrapper.find("[data-testid='current-context']");
      expect(context.findAll("span").length).toBe(3);
      expect(context.text()).toContain("—");
      expect(context.text()).toContain("自动");
      // 设置抽屉与提示位于内容区域（body）内，随常驻栏方向自动避开栏占位。
      await wrapper.find("[data-testid='open-settings']").trigger("click");
      expect(wrapper.find(".panel-shell__body .panel-drawer__overlay").exists()).toBe(true);

      setViewport(390, 844);
      window.dispatchEvent(new Event("resize"));
      await nextTick();
      await flushPromises();
      expect(main.attributes("data-rail-placement")).toBe("top");
      expect(main.classes()).toContain("panel-shell--rail-top");
      expect(wrapper.find(".panel-rail").classes()).toContain("panel-rail--top");
      expect(wrapper.find("[data-testid='current-context']").text()).toBe("上下文：— · 自动");
      expect(wrapper.find(".panel-rail__status .status-badge").exists()).toBe(true);
      expect(wrapper.find("button[aria-label='钉住']").text()).toBe("钉住");
      expect(wrapper.find("button[aria-label='编辑布局']").text()).toBe("编辑布局");
      expect(wrapper.find("button[aria-label='设置']").text()).toBe("设置");

      // 回到宽屏重新进入左侧；滞回区间保持当前方向。
      setViewport(1600, 900);
      window.dispatchEvent(new Event("resize"));
      await nextTick();
      expect(main.attributes("data-rail-placement")).toBe("left");
      setViewport(1200, 1000); // 宽高比 1.2，处于 1.15–1.25 滞回区间，保持左栏
      window.dispatchEvent(new Event("resize"));
      await nextTick();
      expect(main.attributes("data-rail-placement")).toBe("left");
    } finally {
      setViewport(originalWidth, originalHeight);
    }
  });
});
