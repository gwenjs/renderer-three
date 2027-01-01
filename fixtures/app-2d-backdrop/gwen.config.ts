import { defineConfig } from "@gwenjs/app";
import rendererThree from "@gwenjs/renderer-three/module";

export default defineConfig({
  mainScene: "level",
  // Blue: no tile of the tests has this colour.
  modules: [rendererThree({ clearColor: 0x0000ff })],
});
