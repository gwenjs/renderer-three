import path from "node:path";
import { defineConfig, devices } from "@playwright/test";

const root = path.resolve(import.meta.dirname, "../..");

/** The wall-clock gates, `pnpm bench`: their limits compare measures of one run. */
export default defineConfig({
  testDir: ".",
  outputDir: path.join(root, "test-results"),
  testMatch: "**/*.pw.ts",
  retries: 0,
  workers: 1,
  timeout: 300_000,
  reporter: [["list"]],
  webServer: [
    { fixture: "app-2d-crowd", port: 4185 },
    { fixture: "app-2d-backdrop", port: 4177 },
  ].map(({ fixture, port }) => ({
    command: `node scripts/e2e-garage.mjs ${fixture} ${port}`,
    cwd: root,
    url: `http://127.0.0.1:${port}/`,
    timeout: 120_000,
    reuseExistingServer: false,
  })),
  projects: [
    {
      name: "chromium",
      // No GPU on the CI runner: WebGL runs on SwiftShader, here as there.
      use: {
        ...devices["Desktop Chrome"],
        launchOptions: { args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] },
      },
    },
  ],
});
