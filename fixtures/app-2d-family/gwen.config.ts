import { defineConfig } from "@gwenjs/app";
import camera2d from "@gwenjs/camera2d/module";
import rendererHtml from "@gwenjs/renderer-html/module";
import rendererThree from "@gwenjs/renderer-three/module";

/** The boxes on three.js, the score on HTML, and the 2D camera: three packages of the family. */
export default defineConfig({
  mainScene: "world",
  modules: [
    rendererThree({ clearColor: 0x202020 }),
    rendererHtml({ layers: { main: { order: 1 } } }),
    camera2d(),
  ],
  contracts: { visual: "@gwenjs/renderer-three" },
});
