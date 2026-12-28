import { useActor } from "#gwen/actor";
import { defineScene, onEnter } from "#gwen/scene";
import { Sign } from "../actors/sign.js";

export const Linked = defineScene("linked", () => {
  const signs = useActor(Sign);
  onEnter(() => {
    signs.spawn();
  });
});
