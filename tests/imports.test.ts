import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { root, sources, specifiersOf } from "./support/repo.js";

/** Public entries of core a plugin may import at runtime. Never `/internal`, `/testing`, `/node`. */
const CORE_ENTRIES = new Set([
  "@gwenjs/core",
  "@gwenjs/core/actor",
  "@gwenjs/core/system",
  "@gwenjs/core/scene",
]);
const KIT_ENTRIES = new Set(["@gwenjs/kit", "@gwenjs/kit/plugin", "@gwenjs/kit/module"]);
/** The engine entries of docs/kit/leaving-core.md. The build resolves each to its core subpath. */
const ENGINE_ENTRIES = new Set([
  "#gwen/core",
  "#gwen/bridge",
  "#gwen/system",
  "#gwen/actor",
  "#gwen/scene",
  "#gwen/tween",
]);

/** Why a runtime specifier of `src` is refused, or `undefined` when it is allowed. */
function refusal(specifier: string): string | undefined {
  if (specifier.startsWith("./") || specifier.startsWith("../")) return undefined;
  if (specifier === "three") return undefined;
  if (specifier === "@gwenjs/schema") return undefined;
  if (KIT_ENTRIES.has(specifier) || CORE_ENTRIES.has(specifier)) return undefined;
  if (ENGINE_ENTRIES.has(specifier)) return undefined;
  // The one table of the pictures of the page, shared with the other renderers. Its root entry only.
  if (specifier === "@gwenjs/renderer-core") return undefined;
  return `${specifier} is not @gwenjs/schema, @gwenjs/kit, @gwenjs/renderer-core, a public @gwenjs/core entry or three`;
}

function violations(dir: string): string[] {
  return sources(dir).flatMap((file) =>
    specifiersOf(file).flatMap((specifier) => {
      const why = refusal(specifier);
      return why === undefined ? [] : [`${path.relative(dir, file)}: ${why}`];
    }),
  );
}

const scratch: string[] = [];
afterEach(() => {
  for (const dir of scratch.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("src imports", () => {
  it("src imports only @gwenjs/schema, @gwenjs/kit, @gwenjs/renderer-core, public @gwenjs/core entries and three", () => {
    const srcDir = path.join(root, "src");
    expect(existsSync(srcDir), "src exists").toBe(true);
    const files = sources(srcDir);
    expect(files.length).toBeGreaterThan(0);
    const all = files.flatMap(specifiersOf);
    expect(all).toEqual(
      expect.arrayContaining(["@gwenjs/schema", "@gwenjs/kit/plugin", "#gwen/core", "three"]),
    );
    expect(violations(srcDir)).toEqual([]);
  });

  it("the scan refuses camera-core, the subpaths of renderer-core, internal entries, physics and node builtins in every import form", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "r3-imports-"));
    scratch.push(dir);
    mkdirSync(path.join(dir, "nested"));
    writeFileSync(
      path.join(dir, "a.ts"),
      'import { x } from "@gwenjs/renderer-core/internal";\nexport * from "@gwenjs/camera-core";\n',
    );
    writeFileSync(
      path.join(dir, "nested", "b.ts"),
      'import type { y } from "@gwenjs/core/internal";\nconst z = await import("@gwenjs/physics3d");\nexport type T = import("@gwenjs/core/testing").Q;\n',
    );
    writeFileSync(
      path.join(dir, "c.ts"),
      'import "node:fs";\nimport "three/addons/loaders/GLTFLoader.js";\nimport "@gwenjs/renderer-html";\nconst r = require("@gwenjs/app");\n',
    );
    expect(violations(dir).map(refusedName).sort()).toEqual(
      [
        "@gwenjs/renderer-core/internal",
        "@gwenjs/camera-core",
        "@gwenjs/core/internal",
        "@gwenjs/physics3d",
        "@gwenjs/core/testing",
        "node:fs",
        "three/addons/loaders/GLTFLoader.js",
        "@gwenjs/renderer-html",
        "@gwenjs/app",
      ].sort(),
    );
  });

  it("the scan allows relative imports, three, schema, renderer-core, kit entries and public core entries", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "r3-imports-"));
    scratch.push(dir);
    writeFileSync(
      path.join(dir, "ok.ts"),
      'import { a } from "./a.js";\nimport type { b } from "three";\nimport { c } from "@gwenjs/schema";\nimport { f } from "@gwenjs/renderer-core";\nimport { d } from "@gwenjs/kit/plugin";\nimport { e } from "@gwenjs/core/actor";\n',
    );
    expect(violations(dir)).toEqual([]);
  });
});

/** The refused specifier, the first word of the reason after `file: `. */
function refusedName(line: string): string {
  const reason = line.slice(line.indexOf(": ") + 2);
  const space = reason.indexOf(" ");
  return space === -1 ? reason : reason.slice(0, space);
}
