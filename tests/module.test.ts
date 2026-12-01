import type { GwenKit, PluginDeclaration } from "@gwenjs/schema";
import { describe, expect, it } from "vitest";
import rendererThreeModule from "../src/module.js";

/** A kit that records the plugin declarations and ignores every other call. */
function recordingKit(added: PluginDeclaration[]): GwenKit {
  return {
    addPlugin: (declaration) => {
      added.push(declaration);
    },
    addAutoImports() {},
    addVitePlugin() {},
    addSourceTransform() {},
    extendViteConfig() {},
    hook() {},
    options: {},
  };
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
});
