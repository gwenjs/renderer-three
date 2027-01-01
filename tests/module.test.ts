import type { AutoImport, GwenKit, PluginDeclaration } from "@gwenjs/schema";
import { describe, expect, it } from "vitest";
import rendererThreeModule from "../src/module.js";

/** A kit that records the plugin declarations and the auto-imports and ignores every other call. */
function recordingKit(added: PluginDeclaration[], imports: AutoImport[] = []): GwenKit {
  const kit = {
    addPlugin: (declaration: PluginDeclaration) => {
      added.push(declaration);
    },
    addAutoImports: (entries: AutoImport[]) => {
      imports.push(...entries);
    },
    addVitePlugin() {},
    addSourceTransform() {},
    extendViteConfig() {},
    hook() {},
    options: {},
    useFeature(): void {},
  };
  return kit;
}

describe("module", () => {
  it("the module default export has meta.name @gwenjs/renderer-three and adds a PluginDeclaration", async () => {
    const added: PluginDeclaration[] = [];
    await rendererThreeModule.setup({}, recordingKit(added));
    expect(rendererThreeModule.meta?.name).toBe("@gwenjs/renderer-three");
    expect(added).toHaveLength(1);
    expect(added[0]).toMatchObject({
      src: "@gwenjs/renderer-three",
      export: "ThreeRendererPlugin",
    });
    expect(added[0]).not.toHaveProperty("setup");
  });

  it("the module auto-imports useThree and useThreeObject from @gwenjs/renderer-three", async () => {
    const imports: AutoImport[] = [];
    await rendererThreeModule.setup({}, recordingKit([], imports));
    expect(imports).toEqual([
      { name: "useThree", from: "@gwenjs/renderer-three" },
      { name: "useThreeObject", from: "@gwenjs/renderer-three" },
    ]);
  });

  it("the module implements #gwen/backdrop and #gwen/visual with the entries of the package", () => {
    expect(rendererThreeModule.implements).toEqual({
      backdrop: "@gwenjs/renderer-three/backdrop",
      visual: "@gwenjs/renderer-three/visual",
    });
  });
});
