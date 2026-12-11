import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { expect } from "vitest";

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Asserts the file exists first, so an absent file is an assertion failure, not an ENOENT. */
export function readText(file: string): string {
  expect(existsSync(path.join(root, file)), `${file} exists`).toBe(true);
  return readFileSync(path.join(root, file), "utf8");
}

/** The parsed JSON of a file of the repository, as a record. */
export function readJson(file: string): Record<string, unknown> {
  const parsed: unknown = JSON.parse(readText(file));
  expect(isRecord(parsed), `${file} is a JSON object`).toBe(true);
  return isRecord(parsed) ? parsed : {};
}

/** One dependency section of `package.json` as name -> spec. A missing section is empty. */
export function section(manifest: Record<string, unknown>, name: string): Record<string, string> {
  const value = manifest[name];
  const out: Record<string, string> = {};
  if (!isRecord(value)) return out;
  for (const [key, spec] of Object.entries(value)) if (typeof spec === "string") out[key] = spec;
  return out;
}

/** Every `.ts` file under `dir` (not `.d.ts`). `node_modules` is skipped: the bundle test links the package into a fixture. */
export function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    if (entry === "node_modules") return [];
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) return sources(full);
    return full.endsWith(".ts") && !full.endsWith(".d.ts") ? [full] : [];
  });
}

/** Every module specifier of one file: import, export-from, `import()` and `require()`. */
export function specifiersOf(file: string): string[] {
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
