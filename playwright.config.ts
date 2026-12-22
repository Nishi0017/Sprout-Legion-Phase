import { defineConfig } from "@playwright/test";
export default defineConfig({
  workers: 3,
  testMatch: "**/*.e2e.ts",
  timeout: 60000,
  use: {
    baseURL: "http://127.0.0.1:5180",
    launchOptions: { executablePath: process.env.CHROMIUM_PATH },
  },
  webServer: {
    command: "npm run dev -- --host 127.0.0.1 --port 5180 --strictPort",
    url: "http://127.0.0.1:5180",
  },
});
