import { useEngine } from "@gwenjs/core";
import type { ThreeActorHandle, ThreeActorOptions } from "./types.js";

/** Inert: it already refuses to run outside an engine; the actor binding is added later. */
export function useThree(_options?: ThreeActorOptions): ThreeActorHandle {
  useEngine("useThree");
  return { attach() {}, detach() {}, object: null };
}
