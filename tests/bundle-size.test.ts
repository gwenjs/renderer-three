import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import { isRecord, readJson, root, section } from "./support/repo.js";

/** Gate D11: the physics3d WASM gzip reference of gwen `wasm-size.json` when the spec was written. */
const REFERENCE_GZIP = 292045;
const TOLERANCE = 0.05;
const TOLERANCE_MIN_BYTES = 2048;

interface Measure {
  jsGzip: number;
  jsBrotli: number;
}

/** A build of `scripts/measure-bundle.mjs`: its raw size and the text of its .js files. */
interface Built {
  raw: number;
  text: string;
}

/** The same rule as gwen `scripts/check-wasm-size.mjs`: baseline plus the larger of 5 % and 2048 B. */
function allowedBudget(baseline: number): number {
  return baseline + Math.max(Math.ceil(baseline * TOLERANCE), TOLERANCE_MIN_BYTES);
}

function numberAt(value: unknown, key: string): number {
  const found = isRecord(value) ? value[key] : undefined;
  expect(typeof found, `${key} is a number`).toBe("number");
  return typeof found === "number" ? found : Number.NaN;
}

/** One `{ baseline, budget }` entry of `bundle-budget.json`: `entries[name][metric]`. */
function entryOf(
  name: string,
  metric: "jsGzip" | "jsBrotli",
): { baseline: number; budget: number } {
  const entries = readJson("bundle-budget.json").entries;
  const entry = isRecord(entries) ? entries[name] : undefined;
  expect(isRecord(entry), `entries.${name} exists`).toBe(true);
  const cell = isRecord(entry) ? entry[metric] : undefined;
  expect(isRecord(cell), `entries.${name}.${metric} exists`).toBe(true);
  return { baseline: numberAt(cell, "baseline"), budget: numberAt(cell, "budget") };
}

/** A function exported by `scripts/measure-bundle.mjs`; the file must exist before it is imported. */
async function loadMeasure(exportName: string): Promise<() => Promise<Measure>> {
  const file = path.join(root, "scripts/measure-bundle.mjs");
  expect(existsSync(file), "scripts/measure-bundle.mjs exists").toBe(true);
  const mod: unknown = await import(pathToFileURL(file).href);
  const found = isRecord(mod) ? mod[exportName] : undefined;
  expect(typeof found, `${exportName} is exported by scripts/measure-bundle.mjs`).toBe("function");
  return async () => {
    const result: unknown = typeof found === "function" ? await found() : undefined;
    return { jsGzip: numberAt(result, "jsGzip"), jsBrotli: numberAt(result, "jsBrotli") };
  };
}

/** A function of `scripts/measure-bundle.mjs` that returns a build with its text. */
async function loadBuild(
  exportName: string,
): Promise<(define?: Record<string, string>) => Promise<Built>> {
  const mod: unknown = await import(
    pathToFileURL(path.join(root, "scripts/measure-bundle.mjs")).href
  );
  const found = isRecord(mod) ? mod[exportName] : undefined;
  expect(typeof found, `${exportName} is exported by scripts/measure-bundle.mjs`).toBe("function");
  return async (define) => {
    const result: unknown = typeof found === "function" ? await found(define) : undefined;
    const text = isRecord(result) ? result.text : undefined;
    return { raw: numberAt(result, "raw"), text: typeof text === "string" ? text : "" };
  };
}

describe("what useThreeObject and the sleep code cost", () => {
  it("an app or a library without the useThreeObject import holds none of it", async () => {
    const app = await (await loadBuild("measureThreeApp"))();
    const library = await (await loadBuild("measureLibrary"))();
    const withObject = await (await loadBuild("measureObjectLibrary"))();
    process.stdout.write(`OBJECT_RAW ${withObject.raw - library.raw}\n`);
    expect(app.text).not.toContain("useThreeObject");
    expect(library.text).not.toContain("useThreeObject");
    // The control: the name its context error carries survives minification.
    expect(withObject.text).toContain("useThreeObject");
  });

  it("with sceneKeepAlive off, no sleep code is left", async () => {
    const build = await loadBuild("measureObjectLibrary");
    const on = await build();
    const off = await build({ __GWEN_SCENE_KEEPALIVE__: "false" });
    process.stdout.write(`SLEEP_RAW ${on.raw - off.raw}\n`);
    expect(on.text).toContain("onStateChange");
    expect(off.text).not.toContain("onStateChange");
  });
});

describe("what the entry ./visual costs", () => {
  it("a game that runs the renderer without the entry holds none of it", async () => {
    const without = await (await loadBuild("measureThreeApp"))();
    const boxes = await (await loadBuild("measureBoxesApp"))();
    process.stdout.write(`VISUAL_RAW ${boxes.raw - without.raw}\n`);
    expect(without.text.includes("attribute vec4 tone")).toBe(false);
    // The control: the shader of the boxes survives minification.
    expect(boxes.text.includes("attribute vec4 tone")).toBe(true);
  });
});

describe("bundle budget", () => {
  it("the production bundle gzip and brotli are within bundle-budget.json", async () => {
    const gzip = entryOf("renderer-three", "jsGzip");
    const brotli = entryOf("renderer-three", "jsBrotli");
    const measure = await loadMeasure("measureLibrary");
    const measured = await measure();
    // The CI log keeps the numbers of the Linux runner.
    process.stdout.write(`BUNDLE_MEASURE ${JSON.stringify(measured)}\n`);
    expect(measured.jsGzip).toBeLessThanOrEqual(gzip.budget);
    expect(measured.jsBrotli).toBeLessThanOrEqual(brotli.budget);
  });

  it("bundle-budget.json records version 1, the three pin, the import set and the physics3d reference", () => {
    const budget = readJson("bundle-budget.json");
    expect(budget.version).toBe(1);
    expect(budget.three).toBe(section(readJson("package.json"), "dependencies").three);
    expect(budget.importSet).toEqual(["WebGLRenderer", "Scene", "Camera"]);
    const reference = budget.reference;
    expect(numberAt(reference, "physics3dWasmGzip")).toBe(REFERENCE_GZIP);
    expect(numberAt(budget, "tolerance")).toBe(TOLERANCE);
    expect(numberAt(budget, "toleranceMinBytes")).toBe(TOLERANCE_MIN_BYTES);
  });

  it("every budget is its baseline plus the larger of 5 percent and 2048 bytes, and none is above the reference", () => {
    for (const name of ["renderer-three", "app-3d-three-increment"]) {
      for (const metric of ["jsGzip", "jsBrotli"] as const) {
        const { baseline, budget } = entryOf(name, metric);
        expect(baseline, `${name}.${metric} baseline`).toBeGreaterThan(0);
        expect(budget, `${name}.${metric} budget`).toBe(allowedBudget(baseline));
        expect(budget, `${name}.${metric} budget under the reference`).toBeLessThanOrEqual(
          REFERENCE_GZIP,
        );
      }
    }
  });

  it("a fixture that keeps the whole three namespace is over the recorded budget", async () => {
    const budget = entryOf("renderer-three", "jsGzip").budget;
    const measure = await loadMeasure("measureNamespaceControl");
    const measured = await measure();
    expect(measured.jsGzip).toBeGreaterThan(budget);
  });

  it("the measures are not far below the recorded baselines, so a fixture that lost the import set fails", async () => {
    const cases = [
      { name: "renderer-three", measure: await loadMeasure("measureLibrary") },
      { name: "app-3d-three-increment", measure: await loadMeasure("measureAppIncrement") },
    ];
    for (const { name, measure } of cases) {
      const { baseline, budget } = entryOf(name, "jsGzip");
      const measured = await measure();
      // The same distance below the baseline as the budget is above it.
      expect(measured.jsGzip, `${name} jsGzip`).toBeGreaterThanOrEqual(2 * baseline - budget);
    }
  });

  it("the library build keeps three external", () => {
    const file = path.join(root, "dist/index.js");
    expect(existsSync(file), "dist/index.js exists (run pnpm build first)").toBe(true);
    const text = readFileSync(file, "utf8");
    expect(text).toMatch(/from\s*["']three["']/);
    // Every message of three's own code starts with `THREE.`: its source is not in the library.
    expect(text).not.toContain("THREE.");
  });

  it("the module adds only the recorded three.js increment to a minimal light app", async () => {
    const gzip = entryOf("app-3d-three-increment", "jsGzip");
    const brotli = entryOf("app-3d-three-increment", "jsBrotli");
    const measure = await loadMeasure("measureAppIncrement");
    const measured = await measure();
    expect(measured.jsGzip).toBeLessThanOrEqual(gzip.budget);
    expect(measured.jsBrotli).toBeLessThanOrEqual(brotli.budget);
  });
});
