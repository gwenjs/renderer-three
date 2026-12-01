import { defineScene } from "@gwenjs/core/scene";
import { Camera, Scene, WebGLRenderer } from "three";

export const Main = defineScene("main", () => {
  // The import set the adapter uses, kept alive so this app counts it from the first base.
  Reflect.set(globalThis, "__importSet", [Camera, Scene, WebGLRenderer]);
});
