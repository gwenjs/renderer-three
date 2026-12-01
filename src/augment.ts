import type { ThreeRendererModuleOptions, ThreeRendererProvides } from "./types.js";

declare module "@gwenjs/schema" {
  interface GwenProvides extends ThreeRendererProvides {}
  interface GwenModuleOptions {
    rendererThree?: ThreeRendererModuleOptions;
  }
}
