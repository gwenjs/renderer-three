import { defineConfig } from "@gwenjs/app";
import physics2d from "@gwenjs/physics2d/module";
import rendererThree from "@gwenjs/renderer-three/module";

export default defineConfig({
  mainScene: "level",
  // Blue: no tile of the tests has this colour.
  modules: [physics2d(), rendererThree({ clearColor: 0x0000ff })],
});
