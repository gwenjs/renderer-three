import path from "node:path";
import { defineConfig, devices } from "@playwright/test";

const device = devices["Desktop Chrome"];
if (device === undefined) throw new Error("Desktop Chrome device is absent");
// Its density is 1, as with no density. A test that starts a browser at another one cannot have it.
const { deviceScaleFactor: _density, ...desktopChrome } = device;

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
    {
      name: "chromium",
      // No GPU on the CI runner: WebGL runs on SwiftShader.
      use: {
        ...desktopChrome,
        launchOptions: { args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] },
      },
    },
    // What each browser does its own way: the size of an SVG that says none, and the shader of the maps.
    {
      name: "firefox",
      testMatch: ["svg-size", "tiles", "scenery"].map((name) => `**/${name}.pw.ts`),
      use: { browserName: "firefox" },
    },
    // Known limit: the maps and the scenery are not tested in WebKit here.
    { name: "webkit", testMatch: "**/svg-size.pw.ts", use: { browserName: "webkit" } },
  ],
});
