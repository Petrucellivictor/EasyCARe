import { defineConfig, devices } from "@playwright/test";
import { existsSync } from "node:fs";
import { loadE2eEnv } from "./tests/e2e/support/env";

/**
 * Testes de ponta a ponta contra o Supabase local (`npm run db:start`).
 *   npm run test:e2e                      gera a versão de produção e testa
 *   E2E_DEV=1 npm run test:e2e            usa `next dev` (sem build, mais lento por página)
 * As chaves vêm do .env.local ou, se ele não existir, de `supabase status`.
 */
const port = Number(process.env.E2E_PORT ?? 3120);
const baseURL = `http://localhost:${port}`;
const env = loadE2eEnv(baseURL);

// Alguns ambientes já trazem um Chromium próprio; sem ele, vale o do Playwright.
const systemChromium = "/opt/pw-browsers/chromium";

// Dentro de node_modules para nunca entrar no Git.
const out = "node_modules/.cache/playwright";

export default defineConfig({
  testDir: "./tests/e2e",
  outputDir: `${out}/results`,
  testMatch: "**/*.spec.ts",
  globalTeardown: "./tests/e2e/support/teardown.ts",
  fullyParallel: false,
  workers: 3,
  retries: process.env.CI ? 1 : 0,
  forbidOnly: Boolean(process.env.CI),
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: process.env.CI ? [["list"], ["github"], ["html", { open: "never", outputFolder: `${out}/report` }]] : [["list"]],
  use: {
    baseURL,
    locale: "pt-BR",
    timezoneId: "America/Sao_Paulo",
    screenshot: "only-on-failure",
    actionTimeout: 15_000,
    launchOptions: existsSync(systemChromium) ? { executablePath: systemChromium } : {},
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 900 } } }],
  webServer: {
    command: process.env.E2E_DEV ? `npx next dev -p ${port}` : `npx next build && npx next start -p ${port}`,
    url: `${baseURL}/entrar`,
    timeout: 300_000,
    reuseExistingServer: !process.env.CI,
    env,
  },
});
