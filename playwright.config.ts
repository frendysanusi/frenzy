import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  // The game is real-time and drawn without a graphics card here, so tests run one at a time.
  workers: 1,
  expect: { timeout: 15_000 },
  use: { baseURL: "http://localhost:5173", ...devices["Pixel 7"] },
  webServer: [
    { command: "npm run dev:server", port: 2567, reuseExistingServer: true },
    { command: "npm run dev", port: 5173, reuseExistingServer: true },
  ],
});
