#!/usr/bin/env node
/**
 * Build one fixture game with the real gwen() plugin, then serve the production build.
 *
 *   node scripts/e2e-garage.mjs [fixture] [port]   default: app-3d-garage 4180
 *
 * The Playwright config starts it as a web server. Run `pnpm build` first: the app installs the
 * built module, like a game that depends on the package. `BUILD_MODE=development` keeps the checks of
 * development.
 */
import { mkdirSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { gwen } from "@gwenjs/vite";
import { build, preview } from "vite";

const root = resolve(import.meta.dirname, "..");
const [fixture = "app-3d-garage", port = "4180"] = process.argv.slice(2);
const appRoot = resolve(root, "fixtures", fixture);
const out = mkdtempSync(join(tmpdir(), "renderer-three-e2e-"));
// The module is resolved from the app root like an installed package: link this package there.
const link = join(appRoot, "node_modules/@gwenjs/renderer-three");
try {
  mkdirSync(join(appRoot, "node_modules/@gwenjs"), { recursive: true });
  rmSync(link, { force: true });
  symlinkSync(root, link, "dir");
  await build({
    root: appRoot,
    configFile: false,
    plugins: gwen({ root: appRoot }),
    logLevel: "warn",
    mode: process.env.BUILD_MODE ?? "production",
    build: { outDir: out, emptyOutDir: true },
  });
} finally {
  rmSync(join(appRoot, "node_modules"), { recursive: true, force: true });
  rmSync(join(appRoot, ".gwen"), { recursive: true, force: true });
}

const server = await preview({
  root: appRoot,
  configFile: false,
  build: { outDir: out },
  preview: { host: "127.0.0.1", port: Number(port), strictPort: true },
});
server.printUrls();
const stop = () => {
  server.httpServer.close();
  rmSync(out, { recursive: true, force: true });
  process.exit(0);
};
process.on("SIGTERM", stop);
process.on("SIGINT", stop);
