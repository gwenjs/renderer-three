import { defineGwenModule } from "@gwenjs/kit/module";
import type { ThreeRendererModuleOptions } from "./types.js";

export type { ThreeRendererModuleOptions } from "./types.js";

export default defineGwenModule<ThreeRendererModuleOptions>({
  meta: { name: "@gwenjs/renderer-three", configKey: "rendererThree" },
  implements: {
    backdrop: "@gwenjs/renderer-three/backdrop",
    visual: "@gwenjs/renderer-three/visual",
  },
  setup(options, kit) {
    kit.addPlugin({
      src: "@gwenjs/renderer-three",
      export: "ThreeRendererPlugin",
      name: "@gwenjs/renderer-three",
      provides: ["renderer:three"],
      options,
    });
    kit.addAutoImports([
      { name: "useThree", from: "@gwenjs/renderer-three" },
      { name: "useThreeObject", from: "@gwenjs/renderer-three" },
    ]);
  },
});
