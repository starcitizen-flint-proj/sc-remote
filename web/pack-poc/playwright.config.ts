import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { defineConfig, devices } from "@playwright/test";

const HERE = dirname(fileURLToPath(import.meta.url));
const WEB_ROOT = resolve(HERE, "..");
const VITE_PORT = Number(process.env.SC_REMOTE_POC_VITE_PORT ?? 8894);
const PROD_PORT = Number(process.env.SC_REMOTE_POC_PROD_PORT ?? 8895);

const localBrowserLibs = join(
  homedir(),
  ".local",
  "lib",
  "chromium-deps",
  "usr",
  "lib",
  "x86_64-linux-gnu",
);
const libraryPath = existsSync(localBrowserLibs)
  ? [localBrowserLibs, process.env.LD_LIBRARY_PATH].filter(Boolean).join(delimiter)
  : process.env.LD_LIBRARY_PATH;

const python = resolve(WEB_ROOT, "..", ".venv", "bin", "python");

export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.spec.ts",
  timeout: 45_000,
  expect: { timeout: 8_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  outputDir: resolve(HERE, "test-results"),
  use: {
    viewport: { width: 1100, height: 900 },
    locale: "zh-CN",
    timezoneId: "Asia/Shanghai",
    deviceScaleFactor: 1,
    colorScheme: "dark",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: [
    {
      command: `npx vite --config pack-poc/vite.dev.config.ts --host 127.0.0.1 --port ${VITE_PORT} --strictPort`,
      cwd: WEB_ROOT,
      url: `http://127.0.0.1:${VITE_PORT}/poc-ui-packs.html`,
      reuseExistingServer: !process.env.CI,
      timeout: 30_000,
    },
    {
      command: `"${python}" pack-poc/fixture_server.py --host 127.0.0.1 --port ${PROD_PORT}`,
      cwd: WEB_ROOT,
      url: `http://127.0.0.1:${PROD_PORT}/poc-fixtures/index.json`,
      reuseExistingServer: !process.env.CI,
      timeout: 30_000,
    },
  ],
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1100, height: 900 },
        deviceScaleFactor: 1,
        launchOptions: {
          env: {
            ...process.env,
            ...(libraryPath ? { LD_LIBRARY_PATH: libraryPath } : {}),
          },
        },
      },
    },
  ],
});
