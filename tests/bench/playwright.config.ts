import path from "node:path";
import { defineConfig, devices } from "@playwright/test";

const root = path.resolve(import.meta.dirname, "../..");

/** The wall-clock gates. Not run by the CI: `pnpm bench`, on a quiet machine. */
export default defineConfig({
  testDir: ".",
  outputDir: path.join(root, "test-results"),
  testMatch: "**/*.pw.ts",
  retries: 0,
  workers: 1,
  timeout: 300_000,
  reporter: [["list"]],
  webServer: {
    command: "node scripts/e2e-garage.mjs app-2d-crowd 4185",
    cwd: root,
    url: "http://127.0.0.1:4185/",
    timeout: 120_000,
    reuseExistingServer: false,
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
