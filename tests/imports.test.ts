import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import ts from "typescript";
import { afterEach, describe, expect, it } from "vitest";
import { root, sources } from "./support/repo.js";

/** Public entries of core a plugin may import at runtime. Never `/internal`, `/testing`, `/node`. */
const CORE_ENTRIES = new Set([
  "@gwenjs/core",
  "@gwenjs/core/actor",
  "@gwenjs/core/system",
  "@gwenjs/core/scene",
]);
const KIT_ENTRIES = new Set(["@gwenjs/kit", "@gwenjs/kit/plugin", "@gwenjs/kit/module"]);

/** Why a runtime specifier of `src` is refused, or `undefined` when it is allowed. */
function refusal(specifier: string): string | undefined {
  if (specifier.startsWith("./") || specifier.startsWith("../")) return undefined;
  if (specifier === "three") return undefined;
  if (specifier === "@gwenjs/schema") return undefined;
  if (KIT_ENTRIES.has(specifier) || CORE_ENTRIES.has(specifier)) return undefined;
  return `${specifier} is not @gwenjs/schema, @gwenjs/kit, a public @gwenjs/core entry or three`;
}

/** Every module specifier of one file: import, export-from, `import()` and `require()`. */
function specifiersOf(file: string): string[] {
  const sourceFile = ts.createSourceFile(
    file,
    readFileSync(file, "utf8"),
    ts.ScriptTarget.ES2022,
    true,
  );
  const found: string[] = [];
  const visit = (node: ts.Node): void => {
    if (
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
      node.moduleSpecifier !== undefined &&
      ts.isStringLiteral(node.moduleSpecifier)
    ) {
      found.push(node.moduleSpecifier.text);
    }
    if (
      ts.isImportTypeNode(node) &&
      ts.isLiteralTypeNode(node.argument) &&
      ts.isStringLiteral(node.argument.literal)
    ) {
      found.push(node.argument.literal.text);
    }
    if (ts.isCallExpression(node) && node.arguments.length > 0) {
      const callee = node.expression;
      const [first] = node.arguments;
      const isImportCall = callee.kind === ts.SyntaxKind.ImportKeyword;
      const isRequire = ts.isIdentifier(callee) && callee.text === "require";
      if ((isImportCall || isRequire) && first !== undefined && ts.isStringLiteral(first))
        found.push(first.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return found;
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
  it("src imports only @gwenjs/schema, @gwenjs/kit, public @gwenjs/core entries and three", () => {
    const srcDir = path.join(root, "src");
    expect(existsSync(srcDir), "src exists").toBe(true);
    const files = sources(srcDir);
    expect(files.length).toBeGreaterThan(0);
    const all = files.flatMap(specifiersOf);
    expect(all).toEqual(
      expect.arrayContaining(["@gwenjs/schema", "@gwenjs/kit/plugin", "@gwenjs/core", "three"]),
    );
    expect(violations(srcDir)).toEqual([]);
  });

  it("the scan refuses renderer-core, camera-core, internal entries, physics and node builtins in every import form", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "r3-imports-"));
    scratch.push(dir);
    mkdirSync(path.join(dir, "nested"));
    writeFileSync(
      path.join(dir, "a.ts"),
      'import { x } from "@gwenjs/renderer-core";\nexport * from "@gwenjs/camera-core";\n',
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
        "@gwenjs/renderer-core",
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

  it("the scan allows relative imports, three, schema, kit entries and public core entries", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "r3-imports-"));
    scratch.push(dir);
    writeFileSync(
      path.join(dir, "ok.ts"),
      'import { a } from "./a.js";\nimport type { b } from "three";\nimport { c } from "@gwenjs/schema";\nimport { d } from "@gwenjs/kit/plugin";\nimport { e } from "@gwenjs/core/actor";\n',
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
