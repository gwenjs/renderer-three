import { defineScene, useSystem } from "#gwen/scene";
import { defineSystem } from "#gwen/system";
import { useTiles } from "@gwenjs/renderer-three/backdrop";
import type { BackdropLab } from "../plugins/lab.js";

/** What the spec asks the cave to draw. */
export const asked: { looks?: Parameters<BackdropLab["push"]>[0] } = {};

const Walls = defineSystem("Walls", () => {
  if (asked.looks !== undefined) useTiles(asked.looks.system);
});

/** A map of the scene, and a map of one of its systems. */
export const Cave = defineScene("cave", () => {
  if (asked.looks !== undefined) useTiles(asked.looks.scene);
  useSystem(Walls());
});
