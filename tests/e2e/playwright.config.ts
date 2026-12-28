import path from "node:path";
import { defineConfig, devices } from "@playwright/test";

const desktopChrome = devices["Desktop Chrome"];
if (desktopChrome === undefined) throw new Error("Desktop Chrome device is absent");

const root = path.resolve(import.meta.dirname, "../..");

export default defineConfig({
  testDir: ".",
  outputDir: path.join(root, "test-results"),
  testMatch: "**/*.pw.ts",
  retries: 0,
  workers: 1,
  reporter: [["list"]],
  use: { baseURL: "http://127.0.0.1:4180", trace: "retain-on-failure" },
  // The garage on the base URL, the range at each `physicsHz`, then the board of boxes and the game
  // that names no renderer.
  webServer: [
    { fixture: "app-3d-garage", port: 4180, physicsHz: "60" },
    { fixture: "app-3d-range", port: 4181, physicsHz: "60" },
    { fixture: "app-3d-range", port: 4182, physicsHz: "0" },
    { fixture: "app-2d-boxes", port: 4183, physicsHz: "60" },
    { fixture: "app-2d-linked", port: 4184, physicsHz: "60" },
  ].map(({ fixture, port, physicsHz }) => ({
    command: `node scripts/e2e-garage.mjs ${fixture} ${port}`,
    cwd: root,
    env: { PHYSICS_HZ: physicsHz },
    url: `http://127.0.0.1:${port}/`,
    timeout: 120_000,
    reuseExistingServer: false,
  })),
  projects: [
    {
      name: "chromium",
      // No GPU on the CI runner: WebGL runs on SwiftShader.
      use: {
        ...desktopChrome,
        launchOptions: { args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] },
      },
    },
  ],
});
