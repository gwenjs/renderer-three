import type { GwenPluginProvidedKeys } from "@gwenjs/kit/plugin";
import { expectTypeOf, test } from "vitest";
import type { ThreeRendererPlugin } from "../../src/plugin.js";
import type { ThreeRendererProvides } from "../../src/types.js";

test("renderer:three is the only provided key and matches GwenProvides", () => {
  expectTypeOf<keyof ThreeRendererProvides>().toEqualTypeOf<
    GwenPluginProvidedKeys<typeof ThreeRendererPlugin>
  >();
});
