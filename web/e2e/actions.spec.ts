import { expect, test } from "@playwright/test";

import {
  ADMIN_ORIGIN,
  advanceClock,
  auditEntries,
  pairViaUi,
  setScenario,
  setTransportStatus,
} from "./helpers";

test.describe("动作保护、反馈与审计", () => {
  test("Viewer 点击输入组件提示权限不足且不产生审计", async ({ page, request }) => {
    await setScenario(request, "ship_flight");
    await advanceClock(request, 1000);
    await setTransportStatus(request, 1);
    await pairViaUi(page, request, { permission: "viewer" });
    const before = (await auditEntries(request)).length;

    const lights = page.locator(".component-cell", { hasText: "外部灯" }).locator("button");
    await lights.click();
    await expect(page.locator(".ui-notice")).toContainText("需要控制权限");
    expect((await auditEntries(request)).length).toBe(before);
  });

  test("Controller 动作成功、限流与失败提示，并在管理页按条件筛选审计", async ({
    page,
    request,
    browser,
  }) => {
    await setScenario(request, "ship_flight");
    await advanceClock(request, 1000);
    await setTransportStatus(request, 1);
    await pairViaUi(page, request, { permission: "controller" });
    const before = (await auditEntries(request)).length;
    const newOutcomes = async (): Promise<Array<unknown>> =>
      (await auditEntries(request)).slice(before).map((entry) => entry.outcome);

    const lights = page.locator(".component-cell", { hasText: "外部灯" }).locator("button");
    await lights.click();
    await expect.poll(newOutcomes).toEqual(["ok"]);
    const firstEntry = (await auditEntries(request)).slice(before)[0];
    expect(firstEntry).toMatchObject({ action_name: "v_lights", outcome: "ok" });
    expect(String(firstEntry?.client_ref ?? "")).toHaveLength(12);

    // 时钟未推进：同一动作再次触发命中 200ms 共享限流，显示界面级弹框
    await page.waitForTimeout(120);
    await lights.click();
    await expect(page.locator(".ui-notice")).toContainText("操作过于频繁，请稍后再试");
    await expect.poll(newOutcomes).toEqual(["ok", "rate_limited"]);
    await page.locator(".ui-notice__close").click();
    await expect(page.locator(".ui-notice")).toHaveCount(0);

    // 游戏返回失败（status=5）时显示发送失败弹框
    await advanceClock(request, 500);
    await setTransportStatus(request, 5);
    await lights.click();
    await expect(page.locator(".ui-notice")).toContainText("操作发送失败，请重试");
    await expect.poll(newOutcomes).toEqual(["ok", "rate_limited", "failed"]);
    await page.locator(".ui-notice__close").click();

    // 时钟推进并恢复正常状态后可再次成功
    await advanceClock(request, 500);
    await setTransportStatus(request, 1);
    await lights.click();
    await expect.poll(newOutcomes).toEqual(["ok", "rate_limited", "failed", "ok"]);

    const adminPage = await browser.newPage();
    await adminPage.goto(ADMIN_ORIGIN);
    await adminPage.locator("#audit-action").fill("v_lights");
    await adminPage.locator("#audit-outcome").selectOption("rate_limited");
    await adminPage.getByRole("button", { name: "应用筛选" }).click();
    await expect(adminPage.locator("#audit")).toContainText("v_lights");
    await expect(adminPage.locator("#audit")).toContainText("rate_limited");
    await expect(adminPage.locator("#audit")).not.toContainText("v_charge");

    await adminPage.locator("#audit-action").fill("v_charge");
    await adminPage.locator("#audit-outcome").selectOption("ok");
    await adminPage.getByRole("button", { name: "应用筛选" }).click();
    await expect(adminPage.locator("#audit")).toContainText("当前没有动作审计记录");
    await adminPage.close();
  });
});
