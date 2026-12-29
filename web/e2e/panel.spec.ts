import { expect, test } from "@playwright/test";

import {
  PANEL_ORIGIN,
  auditEntries,
  expandRail,
  openSettings,
  pairViaUi,
  setScenario,
} from "./helpers";

const CONTEXT_LABELS: Record<string, string> = {
  menu_loading: "菜单/加载",
  turret: "炮塔",
  quantum_travel: "量子航行",
  mining: "采矿",
  salvage: "打捞",
  ship_combat: "舰船战斗",
  ship_flight: "舰船飞行",
  on_foot: "徒步",
};

test.describe("面板交互", () => {
  test("上下文自动切换、手动选择钉住与解除钉住", async ({ page, request }) => {
    await setScenario(request, "ship_flight");
    await pairViaUi(page, request, { permission: "controller" });
    await expect(page.getByTestId("current-context")).toHaveAttribute("title", /舰船飞行/);
    await expect(page.locator(".panel-shell__content")).toContainText("起落架");

    for (const [contextId, label] of Object.entries(CONTEXT_LABELS)) {
      await setScenario(request, contextId);
      await expect(page.getByTestId("current-context")).toHaveAttribute(
        "title",
        new RegExp(`上下文：${label}.*自动`),
      );
      await expect(page.getByTestId("current-context")).toHaveAttribute("title", /自动/);
    }

    await expandRail(page);
    await page.getByLabel("切换预设").selectOption("default");
    await expect(page.locator(".panel-rail__select")).toHaveValue("default");
    await expect(page.getByTestId("current-context")).toHaveAttribute("title", /已钉住/);

    await setScenario(request, "on_foot");
    await expect(page.getByTestId("current-context")).toHaveAttribute("title", /徒步/);
    await expect(page.getByTestId("current-context")).toHaveAttribute("title", /已钉住/);
    await expect(page.locator(".panel-rail__select")).toHaveValue("default");

    await page.getByRole("button", { name: "解除钉住" }).click();
    await expect(page.locator(".panel-rail__select")).toHaveValue("on_foot");
    await expect(page.getByTestId("current-context")).toHaveAttribute("title", /自动/);
  });

  test("设置抽屉：缩放、主题、连接诊断与刷新后持久化", async ({ page, request }) => {
    await setScenario(request, "ship_flight");
    await pairViaUi(page, request, { permission: "viewer" });
    await openSettings(page);
    const dialog = page.getByRole("dialog", { name: "面板设置" });
    await expect(dialog.getByTestId("zoom-percent")).toHaveText("100%");
    await dialog.getByRole("button", { name: "放大" }).click();
    await expect(dialog.getByTestId("zoom-percent")).toHaveText("105%");
    await dialog.getByRole("button", { name: "适应屏幕" }).click();
    await expect(dialog.locator(".panel-drawer__hint").first()).toContainText("适应屏幕");
    await expect(dialog.getByTestId("zoom-percent")).not.toHaveText("105%");

    const themeSelect = dialog.getByLabel("指定主题", { exact: true });
    await expect(themeSelect.locator("option").first()).toBeAttached();
    const values = await themeSelect
      .locator("option")
      .evaluateAll((options) => options.map((item) => (item as HTMLOptionElement).value));
    const target = values.find((value) => value !== "DEFAULT");
    expect(target).toBeTruthy();
    await dialog.getByRole("button", { name: "指定主题" }).click();
    await themeSelect.selectOption(target as string);
    await expect(page.locator("main.panel-shell")).toHaveAttribute("data-theme", target as string);

    const diagnostics = dialog.getByTestId("connection-diagnostics");
    await expect(diagnostics).toBeVisible();
    await expect(diagnostics.getByTestId("diag-connection")).toContainText("已连接");
    await expect(diagnostics.getByTestId("diag-context")).toContainText("舰船飞行");
    await expect(diagnostics.getByTestId("diag-action-specs")).toContainText("项");
    await expect(diagnostics.getByTestId("diag-state-version")).toContainText(/v\d+/);
    await expect(diagnostics.getByTestId("diag-preset")).toContainText("舰船飞行");

    const stored = await page.evaluate(() => ({
      canvas: localStorage.getItem("sc-remote.canvas-settings.v1"),
      theme: localStorage.getItem("sc-remote.theme-settings.v1"),
    }));
    expect(JSON.parse(stored.canvas ?? "{}").zoom_mode).toBe("fit");
    expect(JSON.parse(stored.theme ?? "{}").specifiedThemeId).toBe(target);

    await page.reload();
    await expect(page.locator("main.panel-shell")).toHaveAttribute("data-theme", target as string);
    await openSettings(page);
    await expect(
      page.getByRole("dialog", { name: "面板设置" }).locator(".panel-drawer__hint").first(),
    ).toContainText("适应屏幕");
  });

  test("编辑模式：位移保存、撤销重做、动作被拦截与刷新持久化", async ({
    page,
    request,
  }) => {
    await setScenario(request, "ship_flight");
    await pairViaUi(page, request, { permission: "controller" });
    const beforeAudit = (await auditEntries(request)).length;

    await expandRail(page);
    await page.getByRole("button", { name: "编辑布局" }).click();
    const drawer = page.locator("aside[aria-label='编辑面板']");
    await expect(drawer).toBeVisible();

    const lightsCell = page.locator(".component-cell", { hasText: "外部灯" });
    await lightsCell.locator("[data-edit-handle='move']").click();
    await expect(page.locator(".ui-notice")).toHaveCount(0);
    expect((await auditEntries(request)).length).toBe(beforeAudit);

    const move = page.locator("[data-edit-handle='move'][data-component-id='speed']");
    await move.click();
    await expect(drawer).toContainText("组件：speed");
    const xInput = drawer.getByLabel("组件 X 位置");
    await xInput.fill("2");
    await xInput.press("Tab");

    const storedX = async (): Promise<number> =>
      page.evaluate(() => {
        const entries = JSON.parse(localStorage.getItem("sc-remote.presets.v1") ?? "[]") as Array<{
          id: string;
          preset: { components: Array<{ id: string; placement: { x: number } }> };
        }>;
        const entry = entries.find((item) => item.id === "ship_flight");
        return entry?.preset.components.find((item) => item.id === "speed")?.placement.x ?? -1;
      });
    await expect.poll(storedX).toBe(2);

    await drawer.getByRole("button", { name: "撤销" }).click();
    await expect.poll(storedX).toBe(0);
    await drawer.getByRole("button", { name: "重做" }).click();
    await expect.poll(storedX).toBe(2);
    await drawer.getByRole("button", { name: "完成" }).click();

    await page.reload();
    await expect(page.getByTestId("current-context")).toHaveAttribute("title", /舰船飞行/);
    expect(await storedX()).toBe(2);
    expect((await auditEntries(request)).length).toBe(beforeAudit);
  });

  test("移动端竖屏视口切换顶部常驻栏并正常渲染场景预设", async ({ page, request }) => {
    await page.setViewportSize({ width: 800, height: 1200 });
    await setScenario(request, "on_foot");
    await pairViaUi(page, request, { permission: "viewer" });
    await expect(page.locator("main.panel-shell")).toHaveAttribute("data-rail-placement", "top");
    await expect(page.getByTestId("current-context")).toContainText("徒步");
    await expect(page.locator(".panel-shell__content")).toContainText("生命值");
    await expect(page.locator(".panel-shell__content")).toContainText("血氧");
  });

  test("已配对页面刷新复用会话并保留本地设置", async ({ page, request }) => {
    await setScenario(request, "quantum_travel");
    await pairViaUi(page, request, { permission: "viewer" });
    await expect(page.getByTestId("current-context")).toHaveAttribute("title", /量子航行/);
    await page.goto(PANEL_ORIGIN);
    await expect(page.getByTestId("current-context")).toHaveAttribute("title", /量子航行/);
    await expect(page.locator(".panel-shell__content")).toContainText("引擎充能");
  });
});
