import { expect, type APIRequestContext, type Page } from "@playwright/test";

export const PANEL_ORIGIN = `http://127.0.0.1:${process.env.SC_REMOTE_E2E_PANEL_PORT ?? 8875}`;
export const ADMIN_ORIGIN = `http://127.0.0.1:${process.env.SC_REMOTE_E2E_ADMIN_PORT ?? 8876}`;
export const CONTROL_ORIGIN = `http://127.0.0.1:${process.env.SC_REMOTE_E2E_CONTROL_PORT ?? 8877}`;

export async function adminPost(
  request: APIRequestContext,
  path: string,
  data: Record<string, unknown> = {},
): Promise<unknown> {
  const response = await request.post(`${ADMIN_ORIGIN}${path}`, {
    data,
    headers: { Origin: ADMIN_ORIGIN },
  });
  expect(response.ok(), `管理接口 ${path} 返回 ${response.status()}`).toBeTruthy();
  return response.json();
}

export async function controlPost(
  request: APIRequestContext,
  path: string,
  data: Record<string, unknown> = {},
): Promise<unknown> {
  const response = await request.post(`${CONTROL_ORIGIN}${path}`, { data });
  expect(response.ok(), `夹具接口 ${path} 返回 ${response.status()}`).toBeTruthy();
  return response.json();
}

export async function setScenario(
  request: APIRequestContext,
  context: string,
): Promise<void> {
  const result = (await controlPost(request, `/scenario/${context}`)) as {
    context_id: string | null;
  };
  expect(result.context_id).toBe(context);
}

export async function advanceClock(request: APIRequestContext, ms: number): Promise<void> {
  await controlPost(request, `/clock/advance/${ms}`);
}

export async function setTransportStatus(
  request: APIRequestContext,
  status: number,
): Promise<void> {
  await controlPost(request, `/transport/${status}`);
}

export async function adminStatus(
  request: APIRequestContext,
): Promise<Record<string, unknown>> {
  const response = await request.get(`${ADMIN_ORIGIN}/api/status`);
  expect(response.ok()).toBeTruthy();
  return (await response.json()) as Record<string, unknown>;
}

export interface PairOptions {
  permission?: "viewer" | "controller";
  ttlSeconds?: number;
}

export async function pairViaUi(
  page: Page,
  request: APIRequestContext,
  options: PairOptions = {},
): Promise<void> {
  const permission = options.permission ?? "controller";
  await adminPost(request, "/api/pairing/open");
  await page.goto("/pair");
  await page.getByRole("button", { name: "开始配对" }).click();
  const code = page.getByTestId("verification-code");
  await expect(code).toBeVisible();
  const pending = (await adminStatus(request)).pending_pairings as Array<
    Record<string, unknown>
  >;
  const latest = pending.at(-1);
  expect(latest).toBeTruthy();
  expect(latest?.verification_code).toBe((await code.textContent())?.trim());
  await adminPost(request, `/api/pairing/${String(latest?.pairing_id)}/approve`, {
    permission,
    ...(options.ttlSeconds !== undefined ? { ttl_seconds: options.ttlSeconds } : {}),
  });
  await expect(page).not.toHaveURL(/\/pair$/);
  await expect(page.getByTestId("current-context")).toBeVisible();
}

export async function expandRail(page: Page): Promise<void> {
  const expand = page.getByRole("button", { name: "展开并选择预设" });
  if (await expand.isVisible().catch(() => false)) {
    await expand.click();
  }
  const select = page.getByLabel("切换预设");
  if (!(await select.isVisible().catch(() => false))) {
    const toggle = page.getByRole("button", { name: "展开侧栏" });
    if (await toggle.isVisible().catch(() => false)) await toggle.click();
  }
}

export async function waitForRail(page: Page): Promise<void> {
  await expect(page.locator(".panel-rail")).toBeVisible();
}

export async function openSettings(page: Page): Promise<void> {
  await page.getByTestId("open-settings").click();
  await expect(page.getByRole("dialog", { name: "面板设置" })).toBeVisible();
}

export async function closeSettings(page: Page): Promise<void> {
  const dialog = page.getByRole("dialog", { name: "面板设置" });
  if (await dialog.isVisible().catch(() => false)) {
    await dialog.getByRole("button", { name: "关闭" }).click();
  }
}

export async function auditEntries(
  request: APIRequestContext,
): Promise<Array<Record<string, unknown>>> {
  const response = await request.get(`${ADMIN_ORIGIN}/api/audit`);
  expect(response.ok()).toBeTruthy();
  const data = (await response.json()) as { entries: Array<Record<string, unknown>> };
  return data.entries;
}
