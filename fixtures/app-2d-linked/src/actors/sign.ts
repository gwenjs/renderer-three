import { defineActor, useTransform } from "#gwen/actor";
// The game names no renderer: the build links the entry to the module that implements it.
import { useBox } from "#gwen/visual";

export const Sign = defineActor("Sign", () => {
  useTransform().setPosition(100, 50);
  useBox({ w: 40, h: 20, color: "#c5a" });
});
