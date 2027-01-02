import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  isRecord,
  readJson,
  readText,
  root,
  section,
  sources,
  specifiersOf,
} from "./support/repo.js";

const CORE_RANGE = "^1.0.0-alpha.0";
const SCHEMA_RANGE = "^1.0.0-alpha.0";
const STACK_PIN = /^1\.0\.0-integration\.\d{14}\.g[0-9a-f]{7}$/;

describe("repository shape", () => {
  it("package.json exists and names @gwenjs/renderer-three under MPL-2.0 with LICENSE in files", () => {
    const manifest = readJson("package.json");
    expect(manifest.name).toBe("@gwenjs/renderer-three");
    expect(manifest.license).toBe("MPL-2.0");
    expect(manifest.files).toContain("LICENSE");
  });

  it("exports the root, ./module and ./three entries", () => {
    const exportsField = readJson("package.json").exports;
    expect(isRecord(exportsField) ? Object.keys(exportsField) : []).toEqual(
      expect.arrayContaining([".", "./module", "./three"]),
    );
  });

  it('dependencies are exactly { three: "0.186.1", "@types/three": "0.186.0" } and every @gwenjs package is a peer on its framework range', () => {
    const manifest = readJson("package.json");
    expect(section(manifest, "dependencies")).toEqual({
      three: "0.186.1",
      "@types/three": "0.186.0",
    });
    expect(section(manifest, "optionalDependencies")).toEqual({});
    expect(section(manifest, "peerDependencies")).toEqual({
      "@gwenjs/core": CORE_RANGE,
      "@gwenjs/kit": CORE_RANGE,
      "@gwenjs/renderer-core": CORE_RANGE,
      "@gwenjs/schema": SCHEMA_RANGE,
    });
  });

  it("no dependency field outside devDependencies names camera-core or another plugin", () => {
    const manifest = readJson("package.json");
    expect(Object.keys(section(manifest, "peerDependencies"))).toContain("@gwenjs/core");
    const forbidden = [
      "@gwenjs/camera-core",
      "@gwenjs/camera2d",
      "@gwenjs/camera3d",
      "@gwenjs/renderer-html",
      "@gwenjs/physics3d",
      "@gwenjs/assets",
      "@gwenjs/audio",
    ];
    const named = ["dependencies", "optionalDependencies", "peerDependencies"].flatMap((field) =>
      Object.keys(section(manifest, field)).filter((name) => forbidden.includes(name)),
    );
    expect(named).toEqual([]);
  });

  it("devDependencies pin the stack packages to one exact version", () => {
    const dev = section(readJson("package.json"), "devDependencies");
    // The CI moves the named packages to another stack, and pnpm keeps the locked version of a peer
    // that is not named: so `math` and `physics-core` are here, and `camera-core` to be safe.
    const stack = [
      "@gwenjs/app",
      "@gwenjs/camera-core",
      "@gwenjs/core",
      "@gwenjs/kit",
      "@gwenjs/math",
      "@gwenjs/physics-core",
      "@gwenjs/physics2d",
      "@gwenjs/physics3d",
      "@gwenjs/plugin-conformance",
      "@gwenjs/renderer-core",
      "@gwenjs/schema",
      "@gwenjs/vite",
    ];
    // Vitest 4 throws TypeError if toMatch receives undefined. A missing pin becomes the word, which fails the match.
    for (const name of stack) {
      const spec = dev[name] === undefined ? "undefined" : dev[name];
      expect(spec, name).toMatch(STACK_PIN);
    }
    expect(new Set(stack.map((name) => dev[name])).size).toBe(1);
  });

  it("devDependencies name every @gwenjs package of the committed lockfile", () => {
    // Not the file on disk: the CI has moved it to another stack, which may hold a new package.
    const lockfile = execFileSync("git", ["show", "HEAD:pnpm-lock.yaml"], {
      cwd: root,
      encoding: "utf8",
    });
    const locked = new Set(
      [...lockfile.matchAll(/^  '(@gwenjs\/[^@]+)@/gm)].map(([, name]) => name),
    );
    expect(locked).toContain("@gwenjs/core");
    const dev = section(readJson("package.json"), "devDependencies");
    expect([...locked].filter((name) => name === undefined || !(name in dev))).toEqual([]);
  });

  it("gwen manifest declares a plugin that provides renderer:three", () => {
    const gwen = readJson("package.json").gwen;
    expect(isRecord(gwen) ? gwen.type : undefined).toBe("plugin");
    expect(isRecord(gwen) ? gwen.provides : undefined).toEqual(["renderer:three"]);
  });

  it("gwen manifest requires the services the plugin reads", () => {
    const gwen = readJson("package.json").gwen;
    const requires = isRecord(gwen) ? gwen.requires : undefined;
    expect(isRecord(requires) ? requires.services : undefined).toEqual([
      "layerManager",
      "transform:2d",
      "transform:3d",
    ]);
  });

  it("LICENSE, README.md and oxlint.json exist", () => {
    for (const file of ["LICENSE", "README.md", "oxlint.json"]) {
      expect(existsSync(path.join(root, file)), file).toBe(true);
    }
  });

  it("CI runs on every pull request, and the conformance workflow is called", () => {
    const ci = readText(".github/workflows/ci.yml");
    expect(ci).toMatch(/^\s*pull_request:\s*$/m);
    expect(ci).not.toMatch(/pull_request:\s*\n\s*branches:/);
    expect(ci).toContain("gwenjs/gwen/.github/workflows/plugin-conformance.yml@");
  });

  it("finds the gwen stack by commit with latest-run.mjs, never with gh run list", () => {
    const ci = readText(".github/workflows/ci.yml");
    const lookups = ci.match(
      /^ +run: node \.gwen-stack\/scripts\/stack\/latest-run\.mjs --branch "\$GWEN_REF" >> "\$GITHUB_OUTPUT"$/gm,
    );
    expect(ci).not.toContain("gh run list");
    expect(lookups).toHaveLength(1);
    expect(ci.match(/^ +run-id: \$\{\{ steps\.stack-run\.outputs\.run-id \}\}$/gm)).toHaveLength(1);
  });

  // These two read the workflow text. They do not prove the run.
  it("the docs workflow strips the @gwenjs pins, installs, then builds, every action sha-pinned", () => {
    const docs = readText(".github/workflows/deploy-docs.yml");
    expect(docs).toMatch(
      /startswith\("@gwenjs\/"\)[\s\S]*"dependencies","devDependencies","peerDependencies","peerDependenciesMeta"[\s\S]*pnpm install --no-frozen-lockfile --ignore-scripts[\s\S]*pnpm docs:build/,
    );
    const uses = docs.split("\n").filter((l) => /\buses:/.test(l));
    expect(uses).toHaveLength(6);
    expect(uses.every((l) => /@[0-9a-f]{40}\b/.test(l))).toBe(true);
  });

  it("the docs build runs on pull requests to main, only main is deployed, pull requests get their own group", () => {
    const docs = readText(".github/workflows/deploy-docs.yml");
    expect(docs).toMatch(/^ {2}pull_request:\n {4}branches:\n {6}- main$/m);
    expect(docs).toMatch(/^ {2}deploy:\n {4}if: github\.ref == 'refs\/heads\/main'$/m);
    const build = docs.slice(docs.indexOf("  build:\n"), docs.indexOf("  deploy:\n"));
    expect(build).toContain("run: pnpm docs:build");
    expect(build).not.toMatch(/^ {4}if:/m);
    expect(docs).toContain("pages-pr-");
  });

  it("vitest.config.ts defines __GWEN_DEV__, resolves the #gwen entries in every project and inlines renderer-core", () => {
    const config = readText("vitest.config.ts");
    expect(config).toContain("__GWEN_DEV__");
    expect(config).toMatch(/import \{ engineEntryAliases \} from "@gwenjs\/vite"/);
    const projects = config.match(/name: "(?:dev|prod|bundle)"/g) ?? [];
    expect(projects).toHaveLength(3);
    expect(config.match(/resolve,/g) ?? []).toHaveLength(3);
    expect(config).toMatch(/const resolve = \{ alias: engineEntryAliases\(\) \}/);
    expect(config).toMatch(/inline: \["@gwenjs\/renderer-core"\]/);
  });

  it("the library build resolves the #gwen entries with engineEntryAliases", () => {
    for (const file of ["vite.config.ts", "scripts/measure-bundle.mjs"]) {
      const config = readText(file);
      expect(config, file).toMatch(
        /import \{[^}]*\bengineEntryAliases\b[^}]*\} from "@gwenjs\/vite"/,
      );
      expect(config, file).toMatch(/resolve: \{ alias: engineEntryAliases\(\) \}/);
    }
  });

  it("the editor types of the #gwen entries come from @gwenjs/vite/virtual in every tsconfig", () => {
    for (const file of ["tsconfig.json", "tsconfig.test.json"]) {
      const options = readJson(file).compilerOptions;
      const types = isRecord(options) ? options.types : undefined;
      expect(Array.isArray(types) ? types : [], file).toContain("@gwenjs/vite/virtual");
    }
  });

  it("src, tests and fixtures import the core only through #gwen entries, the schema, core/testing and core/node", () => {
    const offenders: string[] = [];
    for (const dir of ["src", "tests", "fixtures"]) {
      for (const file of sources(path.join(root, dir))) {
        const rel = path.relative(root, file);
        for (const specifier of specifiersOf(file)) {
          if (specifier !== "@gwenjs/core" && !specifier.startsWith("@gwenjs/core/")) continue;
          const testOnly =
            specifier === "@gwenjs/core/testing" || specifier === "@gwenjs/core/node";
          if (testOnly && dir === "tests") continue;
          offenders.push(`${rel}: ${specifier}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it("test:bundle runs the bundle project, which dev and prod leave out", () => {
    const scripts = section(readJson("package.json"), "scripts");
    expect(scripts["test:bundle"]).toBe("vitest run --project bundle");
    const config = readText("vitest.config.ts");
    expect(config).toContain('name: "bundle"');
    expect(config).toMatch(/exclude:\s*\[[^\]]*tests\/bundle-size\.test\.ts/);
  });

  it("the first release is 0.1.0, and release-please then follows the version of package.json", () => {
    const config = readJson("release-please-config.json");
    // Without it, release-please makes the first release 1.0.0.
    expect(config).toHaveProperty("initial-version", "0.1.0");
    expect(config).toHaveProperty(["packages", ".", "package-name"], "@gwenjs/renderer-three");
    const { version } = readJson("package.json");
    expect(readJson(".release-please-manifest.json")).toEqual({ ".": version });
  });

  it("the VitePress base is /renderer-three/", () => {
    expect(readText("docs/.vitepress/config.ts")).toContain('base: "/renderer-three/"');
  });

  it("the suite that reads a clock plays last in its job, so its fault hides no other suite", () => {
    const [, suites = ""] = readText(".github/workflows/ci.yml").split("suites=(\n");
    const lines = suites.slice(0, suites.indexOf(")\n")).split("\n");
    expect(
      lines.map((line) => line.trim()).filter((line) => !/^--publish \S+$/.test(line)),
    ).toEqual([
      '--cmd "pnpm add -D @gwenjs/camera2d@* @gwenjs/renderer-html@*"',
      '--cmd "pnpm run test:family"',
      '--cmd "pnpm add -D @gwenjs/cli"',
      '--cmd "pnpm run test:drawing"',
      '--cmd "pnpm run bench"',
      "",
    ]);
  });

  // gwen() reads the Vite plugins of the modules before Vite gives its root: without this one, it
  // looks for them in the current folder and the game loses them.
  it("a script that builds a fixture gives gwen() the folder of the fixture", () => {
    const calls = ["scripts/e2e-garage.mjs", "scripts/measure-bundle.mjs"].flatMap((file) =>
      [...readText(file).matchAll(/plugins: gwen\(.*\)/g)].map(([call]) => `${file} ${call}`),
    );
    expect(calls).toEqual([
      "scripts/e2e-garage.mjs plugins: gwen({ root: appRoot })",
      "scripts/measure-bundle.mjs plugins: gwen({ root: appRoot })",
    ]);
  });

  it("only a push on main of this repository starts a release", () => {
    const release = readText(".github/workflows/release.yml").replace(/\s+/g, " ");
    expect(release).toContain("on: workflow_run:");
    expect(release).toContain("branches: [main]");
    // `branches` reads the name of the head: a branch of a fork can be named main too.
    expect(release).toContain(
      "release-please: name: Release Please runs-on: ubuntu-latest if: >- " +
        "github.event.workflow_run.conclusion == 'success' && " +
        "github.event.workflow_run.event == 'push' && " +
        "github.event.workflow_run.head_repository.full_name == github.repository permissions:",
    );
  });
});
