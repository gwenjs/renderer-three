import { defineConfig } from "@gwenjs/app";
import physics3d from "@gwenjs/physics3d/module";
import rendererThree from "@gwenjs/renderer-three/module";

// `physicsHz` is a build option: the Playwright config builds the range once at 60 and once at 0.
export default defineConfig({
  mainScene: "range",
  engine: { physicsHz: Number(process.env.PHYSICS_HZ ?? 60) },
  modules: [physics3d({ gravity: { y: 0 } }), rendererThree()],
});
