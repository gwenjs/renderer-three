import { defineActor, useTransform } from "#gwen/actor";
import { useBox } from "#gwen/visual";
import { useBox as useHtmlBox } from "@gwenjs/renderer-html/visual";

/** The same box twice: a red one on the canvas, a blue one of renderer-html. */
export const Pair = defineActor("Pair", () => {
  useTransform().setPosition(100, 50);
  useBox({ w: 40, h: 40, color: "#f00" });
  useHtmlBox({ w: 40, h: 40, color: "#00f" });
});
