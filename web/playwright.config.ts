import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, join } from "node:path";
import { defineConfig, devices } from "@playwright/test";

const PANEL_PORT = Number(process.env.SC_REMOTE_E2E_PANEL_PORT ?? 8875);
const ADMIN_PORT = Number(process.env.SC_REMOTE_E2E_ADMIN_PORT ?? 8876);
const CONTROL_PORT = Number(process.env.SC_REMOTE_E2E_CONTROL_PORT ?? 8877);
const MATRIX_ORIGIN = `http://127.0.0.1:${process.env.SC_REMOTE_E2E_MATRIX_PORT ?? 8891}`;

// 本机 WSL 无系统 Chromium 依赖包时，使用用户目录下预置的浏览器共享库（存在时自动启用）。
const localBrowserLibs = join(homedir(), ".local", "lib", "chromium-deps", "usr", "lib", "x86_64-linux-gnu");
const libraryPath = existsSync(localBrowserLibs)
  ? [localBrowserLibs, process.env.LD_LIBRARY_PATH].filter(Boolean).join(delimiter)
  : process.env.LD_LIBRARY_PATH;

export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.spec.ts",
  timeout: 45_000,
  expect: { timeout: 8_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL: `http://127.0.0.1:${PANEL_PORT}`,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: [
    {
      command: "../.venv/bin/python e2e/server.py",
      url: `http://127.0.0.1:${PANEL_PORT}/api/health`,
      reuseExistingServer: !process.env.CI,
      timeout: 30_000,
      env: {
        SC_REMOTE_E2E_PANEL_PORT: String(PANEL_PORT),
        SC_REMOTE_E2E_ADMIN_PORT: String(ADMIN_PORT),
        SC_REMOTE_E2E_CONTROL_PORT: String(CONTROL_PORT),
      },
    },
    {
      // 组件样式矩阵页仅在测试时通过 Vite 开发服务提供，不进入发布版 dist。
      command: "npm run dev -- --host 127.0.0.1 --port 8891 --strictPort",
      url: `${MATRIX_ORIGIN}/ui-matrix.html`,
      reuseExistingServer: !process.env.CI,
      timeout: 30_000,
    },
  ],
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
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
