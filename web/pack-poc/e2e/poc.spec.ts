import { expect, test, type Page } from "@playwright/test";

const VITE_PORT = Number(process.env.SC_REMOTE_POC_VITE_PORT ?? 8894);
const PROD_PORT = Number(process.env.SC_REMOTE_POC_PROD_PORT ?? 8895);

const TARGETS = [
  { name: "vite-dev", url: `http://127.0.0.1:${VITE_PORT}/poc-ui-packs.html` },
  { name: "fastapi-prod", url: `http://127.0.0.1:${PROD_PORT}/` },
] as const;

type JsonRecord = Record<string, unknown>;

async function openHost(page: Page, url: string): Promise<string[]> {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto(url);
  await page.waitForFunction(() => Boolean((window as unknown as JsonRecord).__POC_HOST__));
  return pageErrors;
}

async function loadScenario(page: Page, name: string): Promise<JsonRecord> {
  return page.evaluate(
    async (scenario) =>
      ((window as unknown as { __POC_HOST__: { loadScenario: (name: string) => Promise<JsonRecord> } })
        .__POC_HOST__.loadScenario(scenario)),
    name,
  );
}

async function loadFault(
  page: Page,
  name: string,
  options?: { timeoutMs?: number },
): Promise<JsonRecord> {
  return page.evaluate(
    async ({ fault, opts }) =>
      (window as unknown as {
        __POC_HOST__: { loadFault: (name: string, options?: { timeoutMs?: number }) => Promise<JsonRecord> };
      }).__POC_HOST__.loadFault(fault, opts),
    { fault: name, opts: options },
  );
}

async function restoreBuiltin(page: Page): Promise<JsonRecord> {
  return page.evaluate(
    async () =>
      ((window as unknown as { __POC_HOST__: { restoreBuiltin: () => Promise<JsonRecord> } })
        .__POC_HOST__.restoreBuiltin()),
  );
}

async function getStatus(page: Page): Promise<JsonRecord> {
  return page.evaluate(
    () => (window as unknown as { __POC_HOST__: { getStatus: () => JsonRecord } }).__POC_HOST__.getStatus(),
  );
}

async function apiCall<R = JsonRecord>(page: Page, method: string, ...args: unknown[]): Promise<R> {
  return page.evaluate(
    ({ methodName, callArgs }) => {
      const host = (window as unknown as { __POC_HOST__: Record<string, (...args: unknown[]) => unknown> })
        .__POC_HOST__;
      return host[methodName]!(...callArgs);
    },
    { methodName: method, callArgs: args },
  ) as Promise<R>;
}

for (const target of TARGETS) {
  test.describe(`P0 外观包验证 · ${target.name}`, () => {
    test("独立产物替换/恢复单个组件，共享 Vue 单例与响应式更新", async ({ page }) => {
      const errors = await openHost(page, target.url);
      const initial = await getStatus(page);
      expect(initial.surface).toBe("builtin");
      expect(initial.styleLinkCount).toBe(0);
      expect(await page.locator('[data-testid="builtin-value-slot"] .ui-value').count()).toBe(1);
      expect(await page.locator(".poc-value").count()).toBe(0);

      await apiCall(page, "resetLifecycle");
      const loaded = await loadScenario(page, "default");
      expect(loaded.phase).toBe("ready");
      expect(loaded.surface).toBe("external");
      expect(loaded.packId).toBe("poc-pack");
      expect(loaded.version).toBe("1.0.0");
      expect(loaded.settings).toEqual({
        glow: 0.5,
        accent: "#4aa8ff",
        flipSpeed: 1,
        scanlines: true,
        font: "poc",
      });
      expect(loaded.styleLinkCount).toBe(1);
      expect(loaded.scriptCount).toBe(0);
      expect(loaded.packScopeCount).toBe(2);
      expect(loaded.missingRuntimeHelpers).toEqual([]);
      expect(loaded.runtimeKeys).toBeGreaterThan(100);
      expect(Array.isArray(loaded.styleLinkHrefs)).toBe(true);
      expect((loaded.styleLinkHrefs as string[])[0]).toContain(
        `/api/ui-packs/poc-pack/${String(loaded.revision)}/assets/pack.css`,
      );

      const external = page.locator('[data-testid="active-value-slot"] .poc-value');
      await expect(external).toBeVisible();
      await expect(external).toHaveAttribute("data-mounted", "true");
      await expect(external).toHaveAttribute("data-injected", "ctx-initial");
      await expect(page.locator('[data-testid="active-value-slot"] .poc-pack-scope')).toHaveAttribute(
        "data-sc-ui-pack",
        "poc-pack@1.0.0",
      );
      expect(await page.locator('[data-testid="builtin-value-slot"] .ui-value').count()).toBe(1);

      // provide/inject 与响应式跨宿主导入：同一次 Vue 运行时实例才可见。
      await apiCall(page, "setInjected", "ctx-updated");
      await expect(external).toHaveAttribute("data-injected", "ctx-updated");

      // 同一状态流驱动外部读数与相邻内置读数。
      await apiCall(page, "setValue", 245.6, false);
      const externalDigits = await page
        .locator('[data-testid="active-value-slot"] .poc-value__digits')
        .evaluate((element) => element.textContent);
      expect(externalDigits).toBe("245.6");
      await expect(page.locator('[data-testid="builtin-value-slot"] .ui-value__num')).toHaveText("245.6");
      expect((await getStatus(page)).valueLampColor).toBe("Critical");

      await apiCall(page, "setValue", null, false);
      await expect(external).toHaveAttribute("data-valid", "false");
      const missingText = await page
        .locator('[data-testid="active-value-slot"] .poc-value')
        .evaluate((element) => element.textContent ?? "");
      expect(missingText).toContain("--");
      await expect(page.locator('[data-testid="active-value-slot"] .poc-value__unit')).toHaveCount(0);
      await expect(page.locator('[data-testid="builtin-value-slot"] .ui-value__num')).toHaveText("--");

      await apiCall(page, "setValue", 178.4, true);
      await expect(external).toHaveAttribute("data-stale", "true");
      await expect(external).toHaveAttribute("data-valid", "false");
      await expect(page.locator('[data-testid="builtin-value-slot"] .ui-value__num')).toHaveText("--");
      await apiCall(page, "setValue", 178.4, false);
      await expect(external).toHaveAttribute("data-valid", "true");
      expect((await getStatus(page)).valueLampColor).toBe("Base");

      // 卸载与重挂验证生命周期、监听与宿主实例保持。
      const beforeUnmount = await getStatus(page);
      const beforeLifecycle = beforeUnmount.lifecycle as { mounted: number; unmounted: number };
      expect(beforeLifecycle.mounted).toBeGreaterThanOrEqual(1);
      await apiCall(page, "setViewMounted", false);
      const unmountedStatus = await getStatus(page);
      expect((unmountedStatus.lifecycle as { unmounted: number }).unmounted).toBe(
        beforeLifecycle.unmounted + 1,
      );
      expect(await page.locator('[data-testid="view-unmounted"]').count()).toBe(1);
      await apiCall(page, "setViewMounted", true);
      const remountedStatus = await getStatus(page);
      expect((remountedStatus.lifecycle as { mounted: number }).mounted).toBe(
        beforeLifecycle.mounted + 1,
      );
      await expect(page.locator('[data-testid="active-value-slot"] .poc-value')).toBeVisible();

      // 恢复内置：外部样式与视图清理干净，但组件脚本副作用不承诺撤销。
      const restored = await restoreBuiltin(page);
      expect(restored.surface).toBe("builtin");
      expect(restored.styleLinkCount).toBe(0);
      expect(restored.scriptCount).toBe(0);
      expect(restored.packScopeCount).toBe(0);
      expect(await page.locator(".poc-value").count()).toBe(0);
      await expect(page.locator('[data-testid="active-value-slot"] .ui-value')).toBeVisible();
      const probePadding = await page.evaluate(() => {
        const probe = document.createElement("div");
        probe.className = "poc-value";
        const frame = document.createElement("div");
        frame.className = "poc-value__frame";
        probe.appendChild(frame);
        document.body.appendChild(probe);
        const padding = getComputedStyle(probe).padding;
        probe.remove();
        return padding;
      });
      expect(probePadding).toBe("0px");
      expect(errors).toEqual([]);
    });

    test("参数快照、修订号、离线资源、受限 SVG 与字体回退", async ({ page }) => {
      const errors = await openHost(page, target.url);
      const resourceUrls: string[] = [];
      page.on("response", (response) => {
        if (response.url().includes("/api/ui-packs/")) resourceUrls.push(response.url());
      });
      const index = (await page.evaluate(async () =>
        (await fetch("/poc-fixtures/index.json", { cache: "no-store" })).json(),
      )) as {
        scenarios: Record<string, { revision: string; warnings: string[] }>;
      };
      expect(index.scenarios.default!.warnings).toEqual([]);
      expect(index.scenarios.valid!.warnings).toEqual([]);
      expect(index.scenarios.invalid!.warnings).toEqual(
        expect.arrayContaining([
          "settings.glow.above_max",
          "settings.accent.invalid_color",
          "settings.flipSpeed.not_number",
          "settings.unknownParameter.unknown",
        ]),
      );
      expect(index.scenarios.malformed!.warnings).toEqual(["settings.invalid_json"]);

      const initial = await loadScenario(page, "default");
      expect(initial.revision).toBe(index.scenarios.default!.revision);
      const external = page.locator('[data-testid="active-value-slot"] .poc-value');
      await expect(external).toHaveAttribute("data-glow", "0.5");
      await expect(external).toHaveAttribute("data-accent", "#4aa8ff");
      await expect(external).toHaveAttribute("data-font", "poc");
      await expect(external).toHaveClass(/poc-value--scanlines/);

      await page.waitForFunction(() => {
        const image = document.querySelector<HTMLImageElement>(".poc-value__emblem");
        return image !== null && image.complete && image.naturalWidth > 0;
      });
      const resourceInfo = await page.evaluate(async () => {
        await document.fonts.ready;
        const loadedFaces = await document.fonts.load('700 30px "poc-pack-flip"');
        const frame = document.querySelector(".poc-value__frame");
        const cell = document.querySelector(".poc-value__cell");
        const emblem = document.querySelector<HTMLImageElement>(".poc-value__emblem");
        const frameStyle = frame ? getComputedStyle(frame) : null;
        const cellStyle = cell ? getComputedStyle(cell) : null;
        const resources = performance
          .getEntriesByType("resource")
          .map((entry) => entry.name)
          .filter((name) => name.includes("/api/ui-packs/"));
        return {
          loadedFaces: loadedFaces.length,
          fontCheck: document.fonts.check('700 30px "poc-pack-flip"'),
          backgroundImage: frameStyle?.backgroundImage ?? "",
          animationName: cellStyle?.animationName ?? "",
          animationDuration: cellStyle?.animationDuration ?? "",
          emblemComplete: emblem?.complete ?? false,
          emblemNaturalWidth: emblem?.naturalWidth ?? 0,
          emblemSrc: emblem?.getAttribute("src") ?? "",
          resources,
        };
      });
      expect(resourceInfo.loadedFaces).toBeGreaterThan(0);
      expect(resourceInfo.fontCheck).toBe(true);
      expect(resourceInfo.backgroundImage).toContain(
        `/api/ui-packs/poc-pack/${String(initial.revision)}/assets/assets/texture.png`,
      );
      expect(resourceInfo.animationName).toContain("poc-pack-flip-in");
      expect(resourceInfo.animationDuration).toBe("0.4s");
      expect(resourceInfo.emblemComplete).toBe(true);
      expect(resourceInfo.emblemNaturalWidth).toBeGreaterThan(0);
      expect(resourceInfo.emblemSrc).toContain(
        `/api/ui-packs/poc-pack/${String(initial.revision)}/assets/assets/emblem.svg`,
      );
      expect(resourceInfo.resources.length).toBeGreaterThanOrEqual(5);
      for (const url of resourceInfo.resources) {
        expect(new URL(url).origin).toBe(new URL(target.url).origin);
      }
      expect(resourceUrls.some((url) => url.endsWith("/assets/pack.js"))).toBe(true);
      expect(resourceUrls.some((url) => url.endsWith("/assets/pack.css"))).toBe(true);
      expect(resourceUrls.some((url) => url.endsWith("/assets/assets/texture.png"))).toBe(true);
      expect(resourceUrls.some((url) => url.endsWith("/assets/assets/emblem.svg"))).toBe(true);
      expect(resourceUrls.some((url) => url.endsWith("/assets/assets/poc-flip.woff2"))).toBe(true);

      const valid = await loadScenario(page, "valid");
      expect(valid.phase).toBe("ready");
      expect(valid.revision).toBe(index.scenarios.valid!.revision);
      expect(valid.revision).not.toBe(initial.revision);
      expect(valid.settings).toEqual({
        glow: 0.85,
        accent: "#ffaa33",
        flipSpeed: 1.5,
        scanlines: false,
        font: "system",
      });
      expect(valid.styleLinkCount).toBe(1);
      await expect(external).toHaveAttribute("data-glow", "0.85");
      await expect(external).toHaveAttribute("data-accent", "#ffaa33");
      await expect(external).toHaveAttribute("data-font", "system");
      await expect(external).not.toHaveClass(/poc-value--scanlines/);
      const validAnimation = await page
        .locator(".poc-value__cell")
        .first()
        .evaluate((element) => getComputedStyle(element).animationDuration);
      expect(validAnimation).not.toBe("0.4s");
      expect(parseFloat(validAnimation)).toBeCloseTo(0.4 / 1.5, 2);
      expect((valid.styleLinkHrefs as string[])[0]).toContain(String(valid.revision));

      const invalid = await loadScenario(page, "invalid");
      expect(invalid.phase).toBe("ready");
      expect(invalid.revision).toBe(index.scenarios.invalid!.revision);
      expect(invalid.revision).not.toBe(valid.revision);
      expect(invalid.settings).toEqual({
        glow: 0.5,
        accent: "#4aa8ff",
        flipSpeed: 1,
        scanlines: false,
        font: "poc",
      });
      await expect(external).toHaveAttribute("data-glow", "0.5");
      await expect(external).toHaveAttribute("data-accent", "#4aa8ff");
      await expect(external).toHaveAttribute("data-font", "poc");
      await expect(external).not.toHaveClass(/poc-value--scanlines/);

      const malformed = await loadScenario(page, "malformed");
      expect(malformed.phase).toBe("ready");
      expect(malformed.revision).toBe(index.scenarios.default!.revision);
      expect(malformed.settings).toEqual({
        glow: 0.5,
        accent: "#4aa8ff",
        flipSpeed: 1,
        scanlines: true,
        font: "poc",
      });
      await expect(external).toHaveClass(/poc-value--scanlines/);

      // 字体文件 404 时仍保留文本与操作语义，回退到候选字体。
      await page.route("**/*.woff2", (route) => route.fulfill({ status: 404, body: "" }));
      const fallback = await loadScenario(page, "default");
      expect(fallback.phase).toBe("ready");
      const fallbackInfo = await page.evaluate(() => {
        const element = document.querySelector(".poc-value");
        const digits = document.querySelector(".poc-value__digits");
        return {
          visibleText: element?.textContent ?? "",
          fontFamily: digits ? getComputedStyle(digits).fontFamily : "",
          fontCheck: document.fonts.check('700 30px "poc-pack-flip"'),
        };
      });
      expect(fallbackInfo.visibleText).toContain("178.4");
      expect(fallbackInfo.fontFamily).toContain("DejaVu Sans Mono");
      expect(fallbackInfo.fontCheck).toBe(false);
      await page.unroute("**/*.woff2");

      await restoreBuiltin(page);
      expect(await page.locator("link[data-sc-ui-pack]").count()).toBe(0);
      expect(errors).toEqual([]);
    });

    test("模拟确认按钮：宿主事件根元素绑定、二次确认与禁用提示", async ({ page }) => {
      const errors = await openHost(page, target.url);
      const actionRequests: string[] = [];
      page.on("request", (request) => {
        const url = request.url();
        if (url.includes("/ws") || url.includes("action")) actionRequests.push(url);
      });
      const loaded = await loadScenario(page, "default");
      expect(loaded.phase).toBe("ready");
      const button = page.locator("button.poc-confirm");
      await expect(button).toBeVisible();
      await expect(button).toHaveAttribute("data-phase", "idle");
      // 公开图标工具：通过宿主运行时加载 Lucide 图标。
      await expect(button.locator(".poc-confirm__icon svg")).toBeVisible();

      await apiCall(page, "resetConfirm");
      // 合成不可信点击不触发宿主控制器，真实用户点击才进入确认态。
      await page.evaluate(() => {
        document
          .querySelector("button.poc-confirm")
          ?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      });
      let status = await getStatus(page);
      expect((status.confirm as JsonRecord).clickCount).toBe(0);

      await button.click();
      status = await getStatus(page);
      let confirm = status.confirm as JsonRecord;
      expect(confirm.phase).toBe("confirming");
      expect(confirm.clickCount).toBe(1);
      expect(confirm.trustedClicks).toBe(1);
      expect(confirm.lastTarget).toBe("BUTTON");
      expect(confirm.sentCount).toBe(0);
      await expect(button).toHaveAttribute("data-phase", "confirming");
      await page.waitForTimeout(160);
      const midProgress = Number(await button.getAttribute("data-progress"));
      expect(midProgress).toBeGreaterThan(0);
      expect(midProgress).toBeLessThan(1);

      await button.click();
      await page.waitForFunction(
        () =>
          (window as unknown as { __POC_HOST__: { getStatus: () => { confirm: { sentCount: number } } } })
            .__POC_HOST__.getStatus().confirm.sentCount === 1,
      );
      status = await getStatus(page);
      confirm = status.confirm as JsonRecord;
      expect(confirm.clickCount).toBe(2);
      expect(confirm.sentCount).toBe(1);
      expect(["idle", "sending"]).toContain(confirm.phase);
      await page.waitForFunction(
        () =>
          (window as unknown as { __POC_HOST__: { getStatus: () => { confirm: { result: string | null; phase: string } } } })
            .__POC_HOST__.getStatus().confirm.result === "success",
      );
      status = await getStatus(page);
      expect((status.confirm as JsonRecord).sentCount).toBe(1);
      expect((status.confirm as JsonRecord).phase).toBe("idle");

      // 禁用态：明确提示原因，不进入确认态、不发送。
      await apiCall(page, "resetConfirm");
      await apiCall(page, "setConfirmDisabled", true);
      await button.click({ force: true });
      status = await getStatus(page);
      confirm = status.confirm as JsonRecord;
      expect(confirm.sentCount).toBe(0);
      expect(confirm.unavailableClicks).toBe(1);
      expect(confirm.phase).toBe("idle");
      await expect(button).toHaveAttribute("data-disabled", "true");
      await expect(button).toHaveAttribute("aria-disabled", "true");
      await expect(button).toContainText("需要控制权限");

      // 超时：只点一次不发送，倒计时结束复原。
      await apiCall(page, "setConfirmDisabled", false);
      await apiCall(page, "resetConfirm");
      await button.click();
      await expect(button).toHaveAttribute("data-phase", "confirming");
      await page.waitForTimeout(1450);
      status = await getStatus(page);
      confirm = status.confirm as JsonRecord;
      expect(confirm.phase).toBe("idle");
      expect(confirm.sentCount).toBe(0);
      expect(confirm.progress).toBe(0);

      expect(actionRequests).toEqual([]);
      expect(errors).toEqual([]);
    });

    test("故障：缺少样式时拒绝加载且不执行脚本", async ({ page }) => {
      const errors = await openHost(page, target.url);
      const requests: string[] = [];
      page.on("request", (request) => {
        if (request.url().includes("/api/ui-packs/")) requests.push(request.url());
      });
      const status = await loadFault(page, "missing-style");
      expect(status.phase).toBe("error");
      expect(status.surface).toBe("builtin");
      expect(status.errorStage).toBe("style");
      expect(status.errorCode).toBe("style_load_failed");
      expect(status.styleLinkCount).toBe(0);
      expect(status.scriptCount).toBe(0);
      expect(requests.some((url) => url.endsWith("/manifest"))).toBe(true);
      expect(requests.some((url) => url.endsWith("/assets/pack.js"))).toBe(false);
      expect(await page.locator('[data-testid="active-value-slot"] .ui-value').count()).toBe(1);
      expect(errors).toEqual([]);
    });

    test("故障：错误注册被清理，迟到结果不覆盖", async ({ page }) => {
      const errors = await openHost(page, target.url);
      const status = await loadFault(page, "bad-registration");
      expect(status.phase).toBe("error");
      expect(status.errorStage).toBe("registration");
      expect(status.errorCode).toBe("identity_mismatch");
      expect(status.styleLinkCount).toBe(0);
      expect(status.scriptCount).toBe(0);
      expect(status.surface).toBe("builtin");
      expect(await page.locator(".poc-value").count()).toBe(0);
      const diagnostics = status.diagnostics as Array<{ stage: string; code: string }>;
      expect(diagnostics.some((item) => item.stage === "registration" && item.code === "identity_mismatch")).toBe(true);
      expect(errors).toEqual([]);
    });

    test("故障：Vue 版本冲突在执行前拒绝", async ({ page }) => {
      const errors = await openHost(page, target.url);
      const requests: string[] = [];
      page.on("request", (request) => {
        if (request.url().includes("/api/ui-packs/")) requests.push(request.url());
      });
      const status = await loadFault(page, "version-conflict");
      expect(status.phase).toBe("error");
      expect(status.errorStage).toBe("manifest_validation");
      expect(status.errorCode).toBe("vue_version_incompatible");
      expect(status.styleLinkCount).toBe(0);
      expect(requests.some((url) => url.endsWith("/assets/pack.js"))).toBe(false);
      expect(errors).toEqual([]);
    });

    test("故障：超时清理样式，迟到注册不生效且无未处理异常", async ({ page }) => {
      const errors = await openHost(page, target.url);
      const started = Date.now();
      const status = await loadFault(page, "timeout-late", { timeoutMs: 250 });
      expect(Date.now() - started).toBeLessThan(2500);
      expect(status.phase).toBe("error");
      expect(status.errorStage).toBe("registration");
      expect(status.errorCode).toBe("timeout");
      expect(status.styleLinkCount).toBe(0);
      expect(status.scriptCount).toBe(0);
      expect(status.surface).toBe("builtin");
      await page.waitForTimeout(1500);
      const afterLate = await getStatus(page);
      expect(afterLate.phase).toBe("error");
      expect(afterLate.surface).toBe("builtin");
      expect(afterLate.styleLinkCount).toBe(0);
      expect(afterLate.packScopeCount).toBe(0);
      expect(afterLate.missingRuntimeHelpers).toEqual([]);
      expect(errors).toEqual([]);
    });

    test("故障：单实例渲染异常隔离回退，不影响宿主", async ({ page }) => {
      const errors = await openHost(page, target.url);
      const status = await loadFault(page, "render-error");
      expect(status.phase).toBe("ready");
      expect(status.surface).toBe("external");
      expect(status.renderFailed).toBe(true);
      expect(status.errorStage).toBe("runtime");
      expect(status.errorCode).toBe("component_render_failed:value@1");
      expect(await page.locator('[data-testid="active-value-slot"] .ui-value').count()).toBe(1);
      expect(await page.locator(".poc-value").count()).toBe(0);
      expect(status.styleLinkCount).toBe(1);
      await restoreBuiltin(page);
      const restored = await getStatus(page);
      expect(restored.styleLinkCount).toBe(0);
      expect(restored.surface).toBe("builtin");
      expect(errors).toEqual([]);
    });
  });
}
