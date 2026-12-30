import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { expect, test } from "@playwright/test";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPORTS_DIR = resolve(HERE, "..", "reports");
const VITE_PORT = Number(process.env.SC_REMOTE_POC_VITE_PORT ?? 8894);
const PROD_PORT = Number(process.env.SC_REMOTE_POC_PROD_PORT ?? 8895);

const TARGETS = [
  { name: "vite-dev", url: `http://127.0.0.1:${VITE_PORT}/poc-ui-packs.html` },
  { name: "fastapi-prod", url: `http://127.0.0.1:${PROD_PORT}/` },
] as const;

const BUDGETS = {
  loadTimeoutMs: 5000,
  firstRenderMaxRatio: 3,
  firstRenderMaxExtraMs: 30,
  updateAvgMaxRatio: 3,
  updateAvgMaxExtraMs: 1,
};

type BenchRun = {
  view: string;
  iterations: number;
  firstRenderMs: number;
  updatesTotalMs: number;
  updatesAvgMs: number;
};

type HostWindow = {
  __POC_HOST__: {
    loadScenario: (name: string) => Promise<Record<string, unknown>>;
    getStatus: () => Record<string, unknown>;
  };
  __POC_BENCH__: {
    run: (input: { view: "builtin" | "external"; iterations?: number }) => Promise<BenchRun>;
  };
};

function median(values: number[]): number {
  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[middle] ?? 0;
  return ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
}

function round(value: number, digits = 3): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function fontFamily(query: string): string {
  try {
    return execFileSync("fc-match", ["-f", "%{family}", query], { encoding: "utf8" }).trim();
  } catch {
    return "unknown";
  }
}

test("P0 同状态流首屏与更新基线（内置 vs 外部包）", async ({ browser, page }) => {
  const conditions = {
    browserVersion: browser.version(),
    viewport: { width: 1100, height: 900 },
    deviceScaleFactor: 1,
    locale: "zh-CN",
    timezoneId: "Asia/Shanghai",
    colorScheme: "dark",
    fonts: {
      uiDefault: fontFamily("Microsoft YaHei"),
      monoFallback: fontFamily("DejaVu Sans Mono"),
      packFontFamily: "poc-pack-flip",
    },
    node: process.version,
    iterations: 120,
    measuredRuns: 3,
  };
  const results: Record<string, unknown> = {
    generatedAt: new Date().toISOString(),
    conditions,
    budgets: BUDGETS,
    targets: {},
  };

  for (const target of TARGETS) {
    await page.goto(target.url);
    await page.waitForFunction(() => Boolean((window as unknown as HostWindow).__POC_HOST__));
    const run = (view: "builtin" | "external"): Promise<BenchRun> =>
      page.evaluate(
        async (which) =>
          (window as unknown as HostWindow).__POC_BENCH__.run({ view: which, iterations: 120 }),
        view,
      );

    // 预热后记录 3 次。
    await run("builtin");
    const builtinRuns: BenchRun[] = [];
    for (let index = 0; index < 3; index += 1) builtinRuns.push(await run("builtin"));

    const loadDurations: number[] = [];
    const firstLoad = await page.evaluate(async () =>
      (window as unknown as HostWindow).__POC_HOST__.loadScenario("default"),
    );
    expect(firstLoad.phase).toBe("ready");
    loadDurations.push(Number(firstLoad.loadMs));
    const firstStatus = await page.evaluate(() =>
      (window as unknown as HostWindow).__POC_HOST__.getStatus(),
    );
    for (let index = 0; index < 2; index += 1) {
      const loaded = await page.evaluate(async () =>
        (window as unknown as HostWindow).__POC_HOST__.loadScenario("default"),
      );
      expect(loaded.phase).toBe("ready");
      loadDurations.push(Number(loaded.loadMs));
    }

    await run("external");
    const externalRuns: BenchRun[] = [];
    for (let index = 0; index < 3; index += 1) externalRuns.push(await run("external"));

    const builtinFirst = median(builtinRuns.map((item) => item.firstRenderMs));
    const builtinUpdate = median(builtinRuns.map((item) => item.updatesAvgMs));
    const externalFirst = median(externalRuns.map((item) => item.firstRenderMs));
    const externalUpdate = median(externalRuns.map((item) => item.updatesAvgMs));
    const firstLimit = Math.max(
      builtinFirst * BUDGETS.firstRenderMaxRatio,
      builtinFirst + BUDGETS.firstRenderMaxExtraMs,
    );
    const updateLimit = Math.max(
      builtinUpdate * BUDGETS.updateAvgMaxRatio,
      builtinUpdate + BUDGETS.updateAvgMaxExtraMs,
    );
    const loadMedian = median(loadDurations);

    results.targets = {
      ...(results.targets as Record<string, unknown>),
      [target.name]: {
        builtinRuns,
        externalRuns,
        loadMsRuns: loadDurations,
        summary: {
          builtinFirstRenderMs: round(builtinFirst),
          externalFirstRenderMs: round(externalFirst),
          builtinUpdateAvgMs: round(builtinUpdate),
          externalUpdateAvgMs: round(externalUpdate),
          loadMsMedian: round(loadMedian),
          firstRenderLimitMs: round(firstLimit),
          updateAvgLimitMs: round(updateLimit),
          revision: firstStatus.revision,
        },
      },
    };

    expect(firstLoad.phase).toBe("ready");
    expect(loadMedian).toBeLessThan(BUDGETS.loadTimeoutMs);
    expect(externalFirst).toBeLessThan(firstLimit);
    expect(externalUpdate).toBeLessThan(updateLimit);
  }

  mkdirSync(REPORTS_DIR, { recursive: true });
  writeFileSync(
    resolve(REPORTS_DIR, "performance.json"),
    `${JSON.stringify(results, null, 2)}\n`,
  );
});
