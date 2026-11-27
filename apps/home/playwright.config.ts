import { defineConfig } from "@playwright/test";

// Home 打卡 E2E：在静态导出（与 GitHub Pages 同形态）上运行；仅本地执行，未接入 CI。
const port = Number(process.env.HOME_TEST_PORT ?? 8111);
if (!Number.isInteger(port) || port < 1024 || port > 65535)
  throw new Error("Invalid HOME_TEST_PORT");
const baseURL = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  outputDir: "../../work/970-playwright",
  reporter: [["list"]],
  use: {
    baseURL,
    viewport: { width: 1440, height: 1000 },
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: {
    command: `pnpm run build:static && node tests/e2e/static-server.mjs ${port}`,
    url: `${baseURL}/learning/`,
    reuseExistingServer: false,
    timeout: 300_000,
    // 固定无路径前缀，避免终端中的 Pages 变量导致 /learning/ 404
    env: { NEXT_PUBLIC_HOME_BASE_PATH: "" },
  },
});
