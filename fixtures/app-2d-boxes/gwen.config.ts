import { defineConfig } from "@gwenjs/app";
import rendererThree from "@gwenjs/renderer-three/module";

export default defineConfig({
  mainScene: "board",
  modules: [rendererThree({ clearColor: 0x202020 })],
});
