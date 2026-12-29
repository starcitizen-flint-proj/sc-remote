import { expect, test } from "@playwright/test";

import { ADMIN_ORIGIN, adminStatus, setScenario } from "./helpers";

test.describe("配对、授权与管理入口", () => {
  test("完整配对流程：核对码、期限选择、授权控制、降权与撤销", async ({
    page,
    request,
    browser,
  }) => {
    await setScenario(request, "ship_flight");
    await page.goto("/");
    await expect(page).toHaveURL(/\/pair$/);
    await expect(
      page.getByRole("heading", { name: "与游戏机确认访问权限" }),
    ).toBeVisible();

    const adminPage = await browser.newPage();
    await adminPage.goto(ADMIN_ORIGIN);
    await expect(adminPage.getByRole("heading", { name: "sc-remote 本机管理" })).toBeVisible();
    await adminPage.getByRole("button", { name: "打开两分钟配对窗口" }).click();

    await page.getByRole("button", { name: "开始配对" }).click();
    const code = page.getByTestId("verification-code");
    await expect(code).toBeVisible();
    const codeText = (await code.textContent())?.trim() ?? "";
    expect(codeText).toMatch(/^\d{6}$/);

    const pendingRow = adminPage.locator("#pairings .row").first();
    await expect(pendingRow).toContainText(codeText);
    await expect(pendingRow).toContainText("配对");
    expect((await pendingRow.innerText()).length).toBeGreaterThan(0);
    await pendingRow.locator("select.ttl-select").selectOption("3600");
    await pendingRow.getByRole("button", { name: "批准只读" }).click();

    await expect(page).not.toHaveURL(/\/pair$/);
    await expect(page.locator(".panel-rail__permission")).toHaveAttribute(
      "title",
      "权限：只读权限",
    );
    await expect(page.locator(".panel-rail__connection")).toHaveAttribute(
      "title",
      "连接状态：遥测已连接",
    );
    await expect(page.getByTestId("current-context")).toHaveAttribute("title", /舰船飞行/);

    const sessionRow = adminPage.locator("#sessions .row").last();
    await expect(sessionRow).toContainText("viewer");
    await expect(sessionRow).toContainText("发放");
    await expect(sessionRow).toContainText("到期");
    const sessionId = await sessionRow.getAttribute("data-session-id");
    expect(sessionId).toBeTruthy();

    const status = await adminStatus(request);
    const sessions = status.sessions as Array<Record<string, unknown>>;
    const session = sessions.find((item) => item.session_id === sessionId);
    expect(session).toBeTruthy();
    expect(String(session?.device_label ?? "").length).toBeGreaterThan(0);
    const issuedAt = Date.parse(String(session?.issued_at));
    const expiresAt = Date.parse(String(session?.expires_at));
    expect(Math.round((expiresAt - issuedAt) / 1000)).toBe(3600);

    await sessionRow.getByRole("button", { name: "授权控制" }).click();
    await expect(page.locator(".panel-rail__permission")).toHaveAttribute(
      "title",
      "权限：控制权限",
    );
    await sessionRow.getByRole("button", { name: "降权只读" }).click();
    await expect(page.locator(".panel-rail__permission")).toHaveAttribute(
      "title",
      "权限：只读权限",
    );

    await sessionRow.getByRole("button", { name: "撤销" }).click();
    await expect(page).toHaveURL(/\/pair$/);
    await expect(page.getByRole("button", { name: "开始配对" })).toBeVisible();
    await adminPage.close();
  });
});
