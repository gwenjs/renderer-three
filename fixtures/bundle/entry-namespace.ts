import * as THREE from "three";

export { ThreeRendererPlugin, useThree } from "../../src/index.js";

/** Control: a lookup by name keeps every export of three, so the bundle must be over budget. */
export function lookup(name: string): unknown {
  return Reflect.get(THREE, name);
}
