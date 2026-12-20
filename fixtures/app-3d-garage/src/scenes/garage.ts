import { useActor } from "#gwen/actor";
import { defineScene, onEnter } from "#gwen/scene";
import { Crate } from "../actors/crate.js";

/** Three mesh actors, spawned at each entry. */
export const Garage = defineScene("garage", () => {
  const crates = useActor(Crate);
  onEnter(() => {
    for (const x of [-2, 0, 2]) crates.spawn({ x });
  });
});
