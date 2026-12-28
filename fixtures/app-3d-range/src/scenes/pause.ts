import { defineScene, onEnter, useSystem } from "#gwen/scene";
import { defineSystem, onUpdate } from "#gwen/system";
import { lab } from "../plugins/lab.js";

/** Spawns in the first update of the menu, when the spec asks for it. */
const Menu = defineSystem("menu", () => {
  let done = false;
  onUpdate(() => {
    if (!done && lab.menu === "update") lab.spawnHeld?.();
    done = true;
  });
});

/** A modal overlay holds the simulation. The actors are made in the hold. */
export const Pause = defineScene(
  "pause",
  () => {
    useSystem(Menu());
    onEnter(() => {
      if (lab.menu === "enter") lab.spawnHeld?.();
    });
  },
  { overlay: "modal" },
);
