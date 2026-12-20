import type { ThreeRendererProvides } from "./types.js";

declare module "@gwenjs/schema" {
  interface GwenProvides extends ThreeRendererProvides {}
}
