#!/usr/bin/env node
/**
 * Build fixtures/app-3d-garage with the real gwen() plugin, then serve the production build on
 * http://127.0.0.1:4180. The Playwright config starts it as its web server. Run `pnpm build`
 * first: the app installs the built module, like a game that depends on the package.
 */
import { mkdirSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { gwen } from "@gwenjs/vite";
import { build, preview } from "vite";

const root = resolve(import.meta.dirname, "..");
const appRoot = resolve(root, "fixtures/app-3d-garage");
const out = mkdtempSync(join(tmpdir(), "renderer-three-garage-"));
// The module is resolved from the app root like an installed package: link this package there.
const link = join(appRoot, "node_modules/@gwenjs/renderer-three");
try {
  mkdirSync(join(appRoot, "node_modules/@gwenjs"), { recursive: true });
  rmSync(link, { force: true });
  symlinkSync(root, link, "dir");
  await build({
    root: appRoot,
    configFile: false,
    plugins: gwen(),
    logLevel: "warn",
    mode: "production",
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
  preview: { host: "127.0.0.1", port: 4180, strictPort: true },
});
server.printUrls();
const stop = () => {
  server.httpServer.close();
  rmSync(out, { recursive: true, force: true });
  process.exit(0);
};
process.on("SIGTERM", stop);
process.on("SIGINT", stop);
