import { expect, test } from "@playwright/test";

import { PANEL_ORIGIN, closeSettings, openSettings, pairViaUi } from "./helpers";

test.describe("组件外观包（P3）", () => {
  test("两个独立浏览器上下文独立选包、刷新切回内置并限制网络请求", async ({
    browser,
    request,
  }) => {
    const contextA = await browser.newContext({ baseURL: PANEL_ORIGIN });
    const pageA = await contextA.newPage();
    const requestsA: string[] = [];
    pageA.on("request", (req) => {
      if (req.url().includes("/api/ui-packs")) requestsA.push(req.url());
    });
    await pairViaUi(pageA, request, { permission: "viewer" });
    await expect(pageA.locator(".ui-value").first()).toBeVisible();
    await expect(pageA.locator(".e2e-pack-value")).toHaveCount(0);
    // 配对/内置模式不请求外观包目录或脚本
    expect(requestsA).toEqual([]);

    await openSettings(pageA);
    const selectA = pageA.getByTestId("ui-pack-select");
    await expect(selectA).toBeVisible();
    await expect
      .poll(async () => (await selectA.locator("option").allTextContents()).join(" | "))
      .toContain("E2E 外观包");
    const options = (await selectA.locator("option").allTextContents()).join(" ");
    expect(options).toContain("另一个外观包");
    expect(options).toContain("内置默认（builtin:default）");
    expect(options).not.toContain("bad-pack");
    expect(requestsA.every((url) => url.endsWith("/api/ui-packs"))).toBe(true);

    await selectA.selectOption("external:e2e-pack");
    await expect(pageA.getByTestId("ui-pack-reload-hint")).toBeVisible();
    await expect(pageA.getByTestId("ui-pack-refresh")).toBeVisible();
    await expect(pageA.getByTestId("ui-pack-restore")).toBeVisible();
    // 选择只保存，不即时加载外部脚本
    await expect(pageA.locator(".e2e-pack-value")).toHaveCount(0);
    expect(requestsA.some((url) => url.includes("/e2e-pack/"))).toBe(false);

    await closeSettings(pageA);
    await pageA.reload();
    await expect(pageA.getByTestId("current-context")).toBeVisible();
    const externalValue = pageA.locator(".e2e-pack-value").first();
    await expect(externalValue).toBeVisible();
    await expect(externalValue).toHaveAttribute("data-glow", "0.75");
    await expect(externalValue).toContainText(/速度\d+\.\d+m\/s/);
    await expect(externalValue.locator("img").first()).toHaveAttribute(
      "src",
      /\/api\/ui-packs\/e2e-pack\/[a-f0-9]{12}\/assets\/assets\/emblem\.svg$/,
    );
    await expect(pageA.locator(".ui-title").first()).toBeVisible();
    expect(await externalValue.evaluate((element) => getComputedStyle(element).color)).toBe(
      "rgb(18, 52, 86)",
    );
    expect(requestsA.some((url) => url.includes("/e2e-pack/") && url.endsWith("/manifest"))).toBe(
      true,
    );
    expect(requestsA.some((url) => url.includes("/other-pack/"))).toBe(false);

    // 第二个浏览器上下文保持独立选择
    const contextB = await browser.newContext({ baseURL: PANEL_ORIGIN });
    const pageB = await contextB.newPage();
    const requestsB: string[] = [];
    pageB.on("request", (req) => {
      if (req.url().includes("/api/ui-packs")) requestsB.push(req.url());
    });
    await pairViaUi(pageB, request, { permission: "controller" });
    await expect(pageB.locator(".e2e-pack-value")).toHaveCount(0);
    await expect(pageB.locator(".ui-value").first()).toBeVisible();
    await openSettings(pageB);
    await expect
      .poll(async () => (await pageB.getByTestId("ui-pack-select").locator("option").count()))
      .toBeGreaterThan(1);
    await pageB.getByTestId("ui-pack-select").selectOption("external:other-pack");
    await closeSettings(pageB);
    await pageB.reload();
    await expect(pageB.locator(".other-pack-value").first()).toBeVisible();
    await expect(pageB.locator(".e2e-pack-value")).toHaveCount(0);
    expect(requestsB.some((url) => url.includes("/e2e-pack/") && url.includes("/assets/"))).toBe(
      false,
    );
    await expect(pageA.locator(".e2e-pack-value").first()).toBeVisible();

    // 上下文 A 切回内置：无需重启服务，刷新后恢复，设置与其他设备不受影响
    await openSettings(pageA);
    await pageA.getByTestId("ui-pack-select").selectOption("builtin:default");
    await expect(pageA.getByTestId("ui-pack-reload-hint")).toBeVisible();
    await pageA.getByTestId("ui-pack-refresh").click();
    await pageA.waitForLoadState("domcontentloaded");
    await expect(pageA.getByTestId("current-context")).toBeVisible();
    await expect(pageA.locator(".ui-value").first()).toBeVisible();
    await expect(pageA.locator(".e2e-pack-value")).toHaveCount(0);
    expect(
      await pageA.evaluate(() => localStorage.getItem("sc-remote.ui-pack.v1")),
    ).toContain('"source":"builtin"');
    // 另一设备上下文仍保持自己的外部包
    await pageB.reload();
    await expect(pageB.locator(".other-pack-value").first()).toBeVisible();

    // 强制内置恢复入口：?ui-pack=builtin 不执行外部脚本
    await openSettings(pageA);
    await pageA.getByTestId("ui-pack-select").selectOption("external:e2e-pack");
    await closeSettings(pageA);
    await pageA.reload();
    await expect(pageA.locator(".e2e-pack-value").first()).toBeVisible();
    const forcedRequests: string[] = [];
    pageA.on("request", (req) => {
      if (req.url().includes("/api/ui-packs/e2e-pack")) forcedRequests.push(req.url());
    });
    await pageA.goto("/?ui-pack=builtin");
    await expect(pageA.getByTestId("current-context")).toBeVisible();
    await expect(pageA.locator(".ui-value").first()).toBeVisible();
    await expect(pageA.locator(".e2e-pack-value")).toHaveCount(0);
    await openSettings(pageA);
    await expect(pageA.getByTestId("ui-pack-forced")).toBeVisible();
    await expect(pageA.getByTestId("ui-pack-restore")).toBeVisible();
    await pageA.getByTestId("ui-pack-restore").click();
    await pageA.waitForLoadState("domcontentloaded");
    await expect(pageA.locator(".ui-value").first()).toBeVisible();
    expect(
      await pageA.evaluate(() => localStorage.getItem("sc-remote.ui-pack.v1")),
    ).toContain('"source":"builtin"');
    expect(forcedRequests).toEqual([]);

    await contextA.close();
    await contextB.close();
  });
});


test("独立构建的默认外观包在正式面板中加载并可回退", async ({ page, request }) => {
  await pairViaUi(page, request, { permission: "viewer" });
  await openSettings(page);
  const select = page.getByTestId("ui-pack-select");
  await expect(select).toBeVisible();
  const options = (await select.locator("option").allTextContents()).join(" ");
  test.skip(!options.includes("内置默认外观包"), "未构建独立默认包，跳过一致性烟测");
  await select.selectOption("external:default");
  await closeSettings(page);
  await page.reload();
  await expect(page.getByTestId("current-context")).toBeVisible();
  await expect(page.getByTestId("ui-pack-fallback-notice")).toHaveCount(0);
  await expect(page.locator(".ui-title").first()).toBeVisible();
  await expect(page.locator(".ui-value").first()).toBeVisible();
  await expect(page.locator(".ui-btn").first()).toBeVisible();
  // 默认包的图标视图通过宿主公开 icons.load 工具加载
  await expect(page.locator(".ui-btn__icon-normal svg").first()).toBeVisible();
  await expect(page.locator(".ui-placeholder")).toHaveCount(0);
  await openSettings(page);
  await expect(page.getByTestId("ui-pack-active")).toContainText("内置默认外观包");
  await expect(page.getByTestId("ui-pack-active")).toContainText("external:default");
});
