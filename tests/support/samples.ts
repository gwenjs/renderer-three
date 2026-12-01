import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { root } from "./repo.js";

/** The bodies of the ```ts fences of a markdown text, in order. */
export function tsFences(text: string): string[] {
  return [...text.matchAll(/^```ts\n([\s\S]*?)^```$/gm)].map((match) => match[1] ?? "");
}

/**
 * Compile each source as its own module, next to the built package, and return the diagnostics.
 * `dist/index.d.ts` is a root file so the module augmentations of the package are in the program.
 */
export function compileSamples(sources: readonly string[]): string[] {
  const cache = path.join(root, "node_modules/.cache");
  mkdirSync(cache, { recursive: true });
  const dir = mkdtempSync(path.join(cache, "docs-samples-"));
  try {
    const files = sources.map((source, index) => {
      const file = path.join(dir, `sample-${index}.ts`);
      writeFileSync(file, source);
      return file;
    });
    const program = ts.createProgram({
      rootNames: [...files, path.join(root, "dist/index.d.ts")],
      options: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.ESNext,
        moduleResolution: ts.ModuleResolutionKind.Bundler,
        lib: ["lib.es2022.d.ts", "lib.dom.d.ts"],
        types: [],
        strict: true,
        exactOptionalPropertyTypes: true,
        noUncheckedIndexedAccess: true,
        noEmit: true,
        skipLibCheck: true,
      },
    });
    return ts
      .getPreEmitDiagnostics(program)
      .filter(
        (diagnostic) => diagnostic.file !== undefined && files.includes(diagnostic.file.fileName),
      )
      .map((diagnostic) => {
        const name = path.basename(diagnostic.file?.fileName ?? "");
        return `${name}: ${ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n")}`;
      });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
