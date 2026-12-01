import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:3190";
const demoApiURL = "http://127.0.0.1:18788";
const gracefulShutdown = { signal: "SIGTERM", timeout: 5000 } as const;

export default defineConfig({
  testDir: "./tests/e2e",
  outputDir: "test-results/playwright",
  use: {
    baseURL,
    browserName: "chromium",
    viewport: { width: 1280, height: 800 },
    trace: "retain-on-failure",
  },
  webServer: [
    {
      name: "Demo API",
      command: "node scripts/demo-server.mjs --api-only --port 18788",
      url: `${demoApiURL}/api/catalog`,
      reuseExistingServer: false,
      gracefulShutdown,
    },
    {
      name: "Next.js",
      command: "node node_modules/next/dist/bin/next dev --hostname 127.0.0.1 --port 3190",
      url: baseURL,
      env: { NEXT_PUBLIC_API_BASE: demoApiURL },
      reuseExistingServer: false,
      gracefulShutdown,
    },
  ],
});
