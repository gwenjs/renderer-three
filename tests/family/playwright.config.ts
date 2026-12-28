import path from "node:path";
import { defineConfig } from "@playwright/test";
import e2e from "../e2e/playwright.config.js";

/**
 * `pnpm test:family`: one game with other packages of the family. They are not on npm for this
 * framework, so the CI builds them from their repositories and adds them before this suite.
 */
export default defineConfig({
  ...e2e,
  testDir: ".",
  use: { ...e2e.use, baseURL: "http://127.0.0.1:4186" },
  webServer: {
    command: "node scripts/e2e-garage.mjs app-2d-family 4186",
    cwd: path.resolve(import.meta.dirname, "../.."),
    url: "http://127.0.0.1:4186/",
    timeout: 120_000,
    reuseExistingServer: false,
  },
});
