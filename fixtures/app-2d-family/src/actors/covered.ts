import { defineActor, useTransform } from "#gwen/actor";
import { useBox } from "#gwen/visual";
import { useBox as useHtmlBox } from "@gwenjs/renderer-html/visual";

/** A box of three.js, with a smaller one of renderer-html at the same place when `box` is true. */
export const Covered = defineActor(
  "Covered",
  ({ x, y, box }: { x: number; y: number; box: boolean }) => {
    useTransform().setPosition(x, y);
    useBox({ w: 40, h: 20, color: "#c5a" });
    if (box) useHtmlBox({ w: 10, h: 10, color: "#ff0" });
  },
);
