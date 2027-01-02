import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import { GwenRendererThreeError, RendererThreeErrorCodes } from "../src/errors.js";
import { isRecord, readJson, readText, root } from "./support/repo.js";
import { compileSamples, tsFences } from "./support/samples.js";

const LANGS = [
  { lang: "en", dir: "docs", prefix: "" },
  { lang: "fr", dir: "docs/fr", prefix: "/fr" },
] as const;

/** The markdown pages of one language, as paths relative to `dir` (the other language is skipped). */
function pages(dir: string): string[] {
  const base = path.join(root, dir);
  expect(existsSync(base), `${dir} exists`).toBe(true);
  const walk = (current: string): string[] =>
    readdirSync(current, { withFileTypes: true }).flatMap((entry) => {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        return entry.name === ".vitepress" || (dir === "docs" && entry.name === "fr")
          ? []
          : walk(full);
      }
      return entry.name.endsWith(".md") ? [path.relative(base, full)] : [];
    });
  return walk(base).sort();
}

/** The names a snapshot entry exports, values and types. */
function snapshotNames(subpath: string): string[] {
  const entry = readJson("public-api.snap.json")[subpath];
  expect(isRecord(entry), `public-api.snap.json has ${subpath}`).toBe(true);
  const read = (key: string): string[] => {
    const list = isRecord(entry) ? entry[key] : undefined;
    return Array.isArray(list)
      ? list.filter((name): name is string => typeof name === "string")
      : [];
  };
  return [...read("values"), ...read("types")];
}

/** The relative markdown links of a page as `[file target, fragment]`; the fragment is "" when absent. */
function linksOf(text: string): [string, string][] {
  return [...text.matchAll(/\]\(([^)#\s:]+\.md)(?:#([^)]*))?\)/g)].map((match) => [
    match[1] ?? "",
    match[2] ?? "",
  ]);
}

describe("docs: the numbers of a look", () => {
  it.each(LANGS)(
    "$lang: the page of the looks says what is refused, and that a size of 0 is not",
    ({ dir }) => {
      const text = readText(`${dir}/api/index.md`);
      const said = text.split("\n").find((line) => line.includes("RENDERER:LOOK_INVALID"));
      for (const part of ["`set`", "`NaN`", "`frame`", "`repeat`", "`flipX`", "`w`", "`h`", " 0 "])
        expect(said, part).toContain(part);
      expect(readText(`${dir}/api/errors.md`)).toContain("| `RENDERER:LOOK_INVALID` |");
    },
  );
});

describe("docs: fr errors page", () => {
  it("has one anchor per RENDERER_THREE: code, on the fragment the error links to", () => {
    const text = readText("docs/fr/api/errors.md");
    const codes = Object.values(RendererThreeErrorCodes);
    expect(codes).toHaveLength(3);
    for (const code of codes) {
      const fragment = new GwenRendererThreeError(code, "probe").docsUrl?.split("#")[1];
      expect(fragment, `docsUrl fragment of ${code}`).toBeTruthy();
      expect(text, code).toContain(`### ${code} {#${fragment}}`);
    }
  });
});

describe.each(LANGS)("docs ($lang)", ({ dir, prefix }) => {
  it("the api page has a heading for every name of the root entry of public-api.snap.json", () => {
    const names = snapshotNames(".");
    expect(names).toContain("useThree");
    const text = readText(`${dir}/api/index.md`);
    for (const name of names) expect(text, name).toMatch(new RegExp(`^## ${name}$`, "m"));
  });

  it("the guide shows an actor that calls useThree and attach", () => {
    const text = readText(`${dir}/getting-started.md`);
    expect(text).toMatch(/defineActor\(/);
    expect(text).toMatch(/useThree\(\)/);
    expect(text).toMatch(/\.attach\(/);
  });

  it("the sidebar lists every page and links to no absent page", async () => {
    const config: unknown = (await import("../docs/.vitepress/config.js")).default;
    const locales = isRecord(config) && isRecord(config.locales) ? config.locales : {};
    const locale = locales[prefix === "" ? "root" : "fr"];
    const sidebar = JSON.stringify(isRecord(locale) ? locale.themeConfig : {}) ?? "";
    const links = [...sidebar.matchAll(/"link":"([^"]+)"/g)].map((match) => match[1] ?? "");
    const routes = pages(dir)
      .filter((page) => page !== "index.md")
      .map((page) => `${prefix}/${page.replace(/index\.md$/, "").replace(/\.md$/, "")}`);
    expect(routes.length).toBeGreaterThan(4);
    expect(links.sort()).toEqual(routes.sort());
  });

  it("every relative link of a page reaches an existing page of the same language and, with a fragment, an anchor of that page", () => {
    let checked = 0;
    for (const page of pages(dir)) {
      const file = path.join(root, dir, page);
      for (const [target, fragment] of linksOf(readText(`${dir}/${page}`))) {
        const resolved = path.resolve(path.dirname(file), target);
        const inFrench = resolved.startsWith(path.join(root, "docs/fr") + path.sep);
        expect(inFrench, `${dir}/${page} -> ${target} is in the other language`).toBe(
          prefix === "/fr",
        );
        const text = readText(path.relative(root, resolved));
        if (fragment !== "") {
          expect(text, `${page} -> ${target}#${fragment}`).toContain(`{#${fragment}}`);
        }
        checked += 1;
      }
    }
    expect(checked).toBeGreaterThan(8);
  });
});

describe("docs: twins", () => {
  it("every page of the English site has a French twin and the reverse", () => {
    const en = pages("docs");
    expect(en.length).toBeGreaterThan(4);
    expect(pages("docs/fr")).toEqual(en);
  });
});

describe("README", () => {
  it("shows useThree usage, links the docs site and no longer says the bodies are inert", () => {
    const text = readText("README.md");
    expect(text).toContain("useThree()");
    expect(text).toContain("https://gwenjs.github.io/renderer-three/");
    expect(text.toLowerCase()).not.toContain("inert");
  });

  it("the three names block is the one scripts/readme-three-names.mjs generates from public-api.snap.json", async () => {
    const file = path.join(root, "scripts/readme-three-names.mjs");
    expect(existsSync(file), "scripts/readme-three-names.mjs exists").toBe(true);
    const mod: unknown = await import(pathToFileURL(file).href);
    const render: unknown = Reflect.get(Object(mod), "renderThreeBlock");
    expect(typeof render, "renderThreeBlock is exported").toBe("function");
    const block: unknown =
      typeof render === "function" ? render(readJson("public-api.snap.json")) : undefined;
    expect(typeof block).toBe("string");
    const text = readText("README.md");
    expect(text.slice(text.indexOf("\n## The three entry"))).toBe(block);
  });
});

describe("docs: code samples", () => {
  /** The ts fences of every English page and the README. */
  function englishFences(): string[] {
    const texts = [...pages("docs").map((page) => readText(`docs/${page}`)), readText("README.md")];
    return texts.flatMap(tsFences);
  }

  it("every ts fence of the English pages and the README compiles against the built package", () => {
    // The check itself: a type error and an unknown export are both reported.
    expect(
      compileSamples([
        'import { useThree } from "@gwenjs/renderer-three";\nuseThree({ pose: "transform4d" });\n',
        'import { nope } from "@gwenjs/renderer-three";\nexport const x = nope;\n',
      ]),
    ).toHaveLength(2);
    const fences = englishFences();
    expect(fences.length).toBeGreaterThan(8);
    // Not installed here: `pnpm test:family` compiles a game with it.
    const absent = "Cannot find module '@gwenjs/renderer-html/module'";
    expect(compileSamples(fences).filter((error) => !error.includes(absent))).toEqual([]);
  }, 60_000);

  it("the French pages carry the same ts fences as the English ones", () => {
    expect(englishFences().length).toBeGreaterThan(8);
    for (const page of pages("docs")) {
      expect(tsFences(readText(`docs/fr/${page}`)), page).toEqual(
        tsFences(readText(`docs/${page}`)),
      );
    }
  });
});
