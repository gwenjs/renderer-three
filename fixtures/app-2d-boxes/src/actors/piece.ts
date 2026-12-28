import { defineActor, defineActorPool, onReset, useTransform } from "#gwen/actor";
import { useBox, useImage } from "@gwenjs/renderer-three/visual";
import type { PieceProps } from "../plugins/lab.js";

/** An actor that draws the boxes, then the pictures it is given. */
export const Piece = defineActor("Piece", (props: PieceProps) => {
  const transform = props.at === null ? undefined : useTransform();
  const place = ({ at, turn = 0, scale = [1, 1] }: PieceProps): void => {
    if (at === null || transform === undefined) return;
    transform.setPosition(at[0], at[1]);
    transform.rotateTo(turn);
    transform.scaleTo(scale[0], scale[1]);
  };
  place(props);
  onReset(place);
  return {
    looks: props.looks.map((look) => useBox(look)),
    images: (props.images ?? []).map((look) => useImage(look)),
  };
});
export const PiecePool = defineActorPool(Piece, { size: 1 });
