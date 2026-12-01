import { defineGwenModule } from "@gwenjs/kit/module";
import type { ThreeRendererModuleOptions } from "./types.js";

export default defineGwenModule<ThreeRendererModuleOptions>({
  meta: { name: "@gwenjs/renderer-three", configKey: "rendererThree" },
  setup(options, kit) {
    kit.addPlugin({
      src: "@gwenjs/renderer-three",
      export: "ThreeRendererPlugin",
      name: "@gwenjs/renderer-three",
      provides: ["renderer:three"],
      options,
    });
  },
});
