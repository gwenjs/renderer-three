import path from "node:path";
import { defineConfig, devices } from "@playwright/test";

const device = devices["Desktop Chrome"];
if (device === undefined) throw new Error("Desktop Chrome device is absent");
// Its density is 1, as with no density. A test that starts a browser at another one cannot have it.
const { deviceScaleFactor: _density, ...desktopChrome } = device;

// No GPU on the CI runner: WebGL runs on SwiftShader.
const chromium = {
  ...desktopChrome,
  launchOptions: { args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] },
};
/** The maps and the scenery: half of the time in Chromium, so they have a job of the CI for themselves. */
const LEVELS = ["scenery", "tiles", "tiles-life"].map((name) => `**/${name}.pw.ts`);

const root = path.resolve(import.meta.dirname, "../..");

export default defineConfig({
  testDir: ".",
  outputDir: path.join(root, "test-results"),
  testMatch: "**/*.pw.ts",
  retries: 0,
  workers: 1,
  reporter: [["list"]],
  use: { baseURL: "http://127.0.0.1:4180", trace: "retain-on-failure" },
  // The garage on the base URL, the range at each `physicsHz`, the board of boxes, the game that names
  // no renderer, the game in an element of its page, then the maps in production and in development.
  webServer: [
    { fixture: "app-3d-garage", port: 4180, physicsHz: "60" },
    { fixture: "app-3d-range", port: 4181, physicsHz: "60" },
    { fixture: "app-3d-range", port: 4182, physicsHz: "0" },
    { fixture: "app-2d-boxes", port: 4183, physicsHz: "60" },
    { fixture: "app-2d-linked", port: 4184, physicsHz: "60" },
    { fixture: "app-embedded", port: 4185, physicsHz: "60" },
    { fixture: "app-2d-backdrop", port: 4178, physicsHz: "60" },
    { fixture: "app-2d-backdrop", port: 4179, physicsHz: "60", mode: "development" },
  ].map(({ fixture, port, physicsHz, mode = "production" }) => ({
    command: `node scripts/e2e-garage.mjs ${fixture} ${port}`,
    cwd: root,
    env: { PHYSICS_HZ: physicsHz, BUILD_MODE: mode },
    url: `http://127.0.0.1:${port}/`,
    timeout: 120_000,
    reuseExistingServer: false,
  })),
  projects: [
    { name: "chromium", testIgnore: LEVELS, use: chromium },
    { name: "chromium-levels", testMatch: LEVELS, use: chromium },
    // What each browser does its own way: the size of an SVG that says none, and the shader of the maps.
    ...(["firefox", "webkit"] as const).map((browserName) => ({
      name: browserName,
      testMatch: ["svg-size", "tiles", "scenery"].map((name) => `**/${name}.pw.ts`),
      use: { browserName },
    })),
  ],
});
