import { defineActor, defineActorPool, useTransform } from "#gwen/actor";
import { useScenery, useTiles } from "#gwen/backdrop";
import { getCurrentScope } from "@gwenjs/kit";
import { useBox, useImage } from "@gwenjs/renderer-three/visual";
import type { DecorProps } from "../plugins/lab.js";

/** An actor that draws what it is given. */
export const Decor = defineActor(
  "Decor",
  ({
    tiles = [],
    scenery = [],
    box,
    image,
    at = [0, 0],
    turn = 0,
    scale = 1,
    spoil = false,
  }: DecorProps) => {
    const transform = useTransform();
    transform.setPosition(at[0], at[1]);
    transform.rotateTo(turn);
    transform.scaleTo(scale, scale);
    if (box !== undefined) useBox(box);
    if (image !== undefined) useImage(image);
    const made = tiles.map((look) => {
      // The fields of a grid can come from its class.
      const grid: typeof look.grid = Object.create(look.grid);
      return useTiles({ ...look, grid });
    });
    made.push(...scenery.map((look) => useScenery(look)));
    // The array of the game changes after the call.
    if (spoil) for (const { grid } of tiles) Object.assign(grid.tiles, { 0: 7 });
    return {
      tiles: made,
      scope: getCurrentScope(),
      move: (x: number, y: number) => transform.setPosition(x, y),
    };
  },
);
export const DecorPool = defineActorPool(Decor, { size: 1 });
