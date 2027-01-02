// A game that imports this package and uses nothing of it holds none of its code (gwenjs/gwen#2050).
// Real `vite build` of a game, on the built package (`pnpm build` first).
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { engineEntryAliases } from "@gwenjs/vite";
import { build } from "vite";
import { afterEach, describe, expect, it } from "vitest";
import { root } from "./support/repo.js";

const games: string[] = [];
afterEach(() => {
  for (const game of games.splice(0)) rmSync(game, { recursive: true, force: true });
});

/** The code of the game whose only file is `source`, with this package in its `node_modules`. */
async function gameCode(source: string, dev = false): Promise<string> {
  const game = mkdtempSync(path.join(tmpdir(), "renderer-three-bundle-"));
  games.push(game);
  mkdirSync(path.join(game, "node_modules/@gwenjs"), { recursive: true });
  symlinkSync(root, path.join(game, "node_modules/@gwenjs/renderer-three"), "dir");
  const input = path.join(game, "game.js");
  writeFileSync(input, source);
  const result = await build({
    root: game,
    configFile: false,
    logLevel: "silent",
    resolve: { alias: engineEntryAliases() },
    define: { __GWEN_DEV__: String(dev) },
    build: { write: false, rollupOptions: { input } },
  });
  if (!("output" in result)) throw new Error("one build, one output");
  return result.output
    .map((file) => (file.type === "chunk" ? file.code : file.fileName))
    .join("\n");
}

const EMPTY_GAME = 'console.log("empty game");\n';

describe("a game that imports the package and lists no module", () => {
  it.each([
    ["@gwenjs/renderer-three", "{ useThree }"],
    ["@gwenjs/renderer-three/module", "rendererThree"],
    ["@gwenjs/renderer-three/three", "{ Mesh }"],
    ["@gwenjs/renderer-three/backdrop", "{ useTiles }"],
    ["@gwenjs/renderer-three/visual", "{ preloadImage, useBox, useImage }"],
  ])(
    "an empty game that imports %s and does not use it is the empty game",
    async (entry, name) => {
      const empty = await gameCode(EMPTY_GAME);
      expect(empty).toContain("empty game");
      expect(await gameCode(`import ${name} from "${entry}";\n${EMPTY_GAME}`)).toBe(empty);
      expect(await gameCode(`import "${entry}";\n${EMPTY_GAME}`)).toBe(empty);
    },
    60_000,
  );

  it("a game that draws boxes alone holds no code of the pictures", async () => {
    const drawing = (name: string) =>
      gameCode(`import { ${name} } from "@gwenjs/renderer-three/visual";\nconsole.log(${name});\n`);
    // The shader of the pictures, and the loader of renderer-core.
    const marks = ["textureSize", "cannot be loaded"];
    const [box, image] = [await drawing("useBox"), await drawing("useImage")];
    expect(marks.map((mark) => [image.includes(mark), box.includes(mark)])).toEqual(
      marks.map(() => [true, false]),
    );
  }, 60_000);

  it("a game with looks holds the check of their numbers in development, and nothing of it in production", async () => {
    const source = `import { useBox, useImage } from "@gwenjs/renderer-three/visual";\nconsole.log(useBox, useImage);\n`;
    const holds = async (dev: boolean): Promise<boolean> => {
      const code = await gameCode(source, dev);
      // The code of the looks is there in both.
      expect(code).toContain("textureSize");
      return /Give a (finite )?number|mirror it with/.test(code);
    };
    expect([await holds(true), await holds(false)]).toEqual([true, false]);
  }, 60_000);

  it("a game that draws pictures holds no code of the maps, and one that draws a map does", async () => {
    const holds = async (entry: string, name: string) => {
      const code = `import { ${name} } from "@gwenjs/renderer-three/${entry}";\nconsole.log(${name});\n`;
      return (await gameCode(code)).includes("usampler2D");
    };
    expect([await holds("visual", "useImage"), await holds("backdrop", "useTiles")]).toEqual([
      false,
      true,
    ]);
  }, 60_000);

  it("a game that uses useThree holds its code", async () => {
    const used = `import { useThree } from "@gwenjs/renderer-three";\nconsole.log(useThree);\n`;
    expect(await gameCode(used)).toContain("useThree");
  }, 60_000);
});
