import { defineConfig } from "@playwright/test";

const live = process.env.BASE_URL;   // set to smoke-test a deployed site (read-only checks only)
const port = 4173 + Number(process.env.IA_PORT_OFFSET ?? 0);   // IA_PORT_OFFSET: run several checkouts at once

export default defineConfig({
  testDir: "e2e",
  fullyParallel: false,
  workers: 1,                        // journeys run in order and share one server
  timeout: 90_000,
  expect: { timeout: 20_000 },
  grep: live ? /@smoke/ : undefined,
  use: { baseURL: live ?? `http://127.0.0.1:${port}`, viewport: { width: 1360, height: 900 }, acceptDownloads: true,
    channel: process.env.PW_CHANNEL,   // e.g. "chrome" to use an installed Chrome
    launchOptions: { args: live ? [] : ["--no-proxy-server"] } },
  webServer: live ? undefined : { command: `pnpm exec tsx e2e/server.ts ${port}`, url: `http://127.0.0.1:${port}/api/v1/health`,
    reuseExistingServer: false, timeout: 60_000 },
});
