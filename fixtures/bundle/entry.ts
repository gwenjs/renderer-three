import { Camera, Scene, WebGLRenderer } from "three";

export { ThreeRendererPlugin, useThree } from "../../src/index.js";

/** The three.js classes the adapter uses. Imported here, so a base without them measures them too. */
export const importSet = { Camera, Scene, WebGLRenderer };
