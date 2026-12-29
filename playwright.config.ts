import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:4378";

export default defineConfig({
  testDir: "./tests",
  use: { baseURL },
  projects: [
    { name: "chromium", use: { browserName: "chromium" } },
    { name: "webkit", use: { browserName: "webkit" } },
  ],
  webServer: {
    command: "pnpm preview --host 127.0.0.1 --port 4378 --ignore-lock",
    url: baseURL,
  },
});
