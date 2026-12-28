import { defineActor, useTransform } from "#gwen/actor";
import { useBox } from "#gwen/visual";

export const Hero = defineActor("Hero", ({ x, y }: { x: number; y: number }) => {
  useTransform().setPosition(x, y);
  useBox({ w: 40, h: 20, color: "#c5a" });
});
