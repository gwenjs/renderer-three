#!/usr/bin/env node
/**
 * Size of the production bundles that bundle-budget.json records.
 *
 *   node scripts/measure-bundle.mjs           print the measures as JSON
 *   node scripts/measure-bundle.mjs --write   write bundle-budget.json from this run
 *
 * Every number is the sum, over the emitted .js files of a production `vite build`, of
 * `zlib.gzipSync(level 9)` and `brotliCompressSync(quality 11)`. `minify: true` is explicit: a
 * library build in `es` format does not minify whitespace by default.
 */
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { brotliCompressSync, constants, gzipSync } from "node:zlib";
import { engineEntryAliases, gwen } from "@gwenjs/vite";
import { build } from "vite";

const root = resolve(import.meta.dirname, "..");
const TOLERANCE = 0.05;
const TOLERANCE_MIN_BYTES = 2048;
const REFERENCE_GZIP = 292045;

/** The text of every .js file under `dir`, in name order. */
function textOf(dir) {
  return readdirSync(dir, { recursive: true })
    .map(String)
    .filter((f) => f.endsWith(".js"))
    .sort()
    .map((file) => readFileSync(join(dir, file), "utf8"))
    .join("\n");
}

/** Gzip and brotli sizes of every .js file under `dir`, summed. */
function sizeOf(dir) {
  const files = readdirSync(dir, { recursive: true })
    .map(String)
    .filter((f) => f.endsWith(".js"))
    .sort();
  let raw = 0;
  let jsGzip = 0;
  let jsBrotli = 0;
  for (const file of files) {
    const bytes = readFileSync(join(dir, file));
    raw += bytes.length;
    jsGzip += gzipSync(bytes, { level: 9 }).length;
    jsBrotli += brotliCompressSync(bytes, {
      params: { [constants.BROTLI_PARAM_QUALITY]: 11 },
    }).length;
  }
  return { files, raw, jsGzip, jsBrotli, text: textOf(dir) };
}

/** Bundle one fixture entry as a library: three bundled, every @gwenjs package external. */
async function buildLibrary(entry, define = {}) {
  const out = mkdtempSync(join(tmpdir(), "renderer-three-bundle-"));
  try {
    await build({
      root,
      configFile: false,
      logLevel: "silent",
      mode: "production",
      define: { __GWEN_DEV__: "false", ...define },
      resolve: { alias: engineEntryAliases() },
      build: {
        outDir: out,
        emptyOutDir: true,
        minify: true,
        lib: { entry: resolve(root, entry), formats: ["es"], fileName: () => "index.js" },
        rollupOptions: { external: [/^@gwenjs\//] },
      },
    });
    return sizeOf(out);
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
}

/** Build one fixture app with the real gwen() plugin. */
async function buildApp(name) {
  const appRoot = resolve(root, "fixtures", name);
  const out = mkdtempSync(join(tmpdir(), "renderer-three-app-"));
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
      logLevel: "silent",
      mode: "production",
      build: { outDir: out, emptyOutDir: true, minify: true },
    });
    return sizeOf(out);
  } finally {
    rmSync(out, { recursive: true, force: true });
    rmSync(join(appRoot, "node_modules"), { recursive: true, force: true });
    rmSync(join(appRoot, ".gwen"), { recursive: true, force: true });
  }
}

/** The library fixture: the plugin, `useThree` and the three.js import set. */
export async function measureLibrary() {
  return buildLibrary("fixtures/bundle/entry.ts");
}

/** The library fixture that also exports `useThreeObject`, with `define` on top of production. */
export async function measureObjectLibrary(define = {}) {
  return buildLibrary("fixtures/bundle/entry-object.ts", define);
}

/** The light app with the module and no `useThreeObject` import. */
export async function measureThreeApp() {
  return buildApp("app-3d-three");
}

/** The light app whose actors have a `useBox`. */
export async function measureBoxesApp() {
  return buildApp("app-2d-boxes");
}

/** The control fixture, which keeps the whole three namespace. */
export async function measureNamespaceControl() {
  return buildLibrary("fixtures/bundle/entry-namespace.ts");
}

/** What a game pays: a minimal light app with the module, minus the same app without it. */
export async function measureAppIncrement() {
  const withModule = await buildApp("app-3d-three");
  const without = await buildApp("app-3d-base");
  return {
    jsGzip: withModule.jsGzip - without.jsGzip,
    jsBrotli: withModule.jsBrotli - without.jsBrotli,
    raw: withModule.raw - without.raw,
  };
}

/** The budget of one baseline: the same rule as gwen `scripts/check-wasm-size.mjs`. */
function cell(baseline) {
  return {
    baseline,
    budget: baseline + Math.max(Math.ceil(baseline * TOLERANCE), TOLERANCE_MIN_BYTES),
  };
}

function entryOf(measure) {
  return { jsGzip: cell(measure.jsGzip), jsBrotli: cell(measure.jsBrotli) };
}

if (import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  const manifest = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  const library = await measureLibrary();
  const increment = await measureAppIncrement();
  const record = {
    version: 1,
    three: manifest.dependencies.three,
    fixture:
      "fixtures/bundle/entry.ts (vite build, lib es, minify: true; three bundled; @gwenjs/* external)",
    importSet: ["WebGLRenderer", "Scene", "Camera"],
    reference: {
      physics3dWasmGzip: REFERENCE_GZIP,
      source: "gwenjs/gwen wasm-size.json variants.physics3d (f835ddcd)",
    },
    tolerance: TOLERANCE,
    toleranceMinBytes: TOLERANCE_MIN_BYTES,
    entries: {
      "renderer-three": entryOf(library),
      "app-3d-three-increment": entryOf(increment),
    },
  };
  if (process.argv.includes("--write")) {
    writeFileSync(join(root, "bundle-budget.json"), `${JSON.stringify(record, null, 2)}\n`);
  }
  // The bundle text is for the tests: the printed record holds only the numbers.
  const numbers = (key, value) => (key === "text" ? undefined : value);
  process.stdout.write(`${JSON.stringify({ library, increment, record }, numbers, 2)}\n`);
}
