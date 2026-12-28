import { defineActor, useTransform } from "#gwen/actor";
import { useBox } from "@gwenjs/renderer-three/visual";
import type { PieceProps } from "../plugins/lab.js";

/** An actor that draws the boxes it is given. */
export const Piece = defineActor("Piece", (props: PieceProps) => {
  const { at, turn = 0, scale = [1, 1] } = props;
  if (at !== null) {
    const transform = useTransform();
    transform.setPosition(at[0], at[1]);
    transform.rotateTo(turn);
    transform.scaleTo(scale[0], scale[1]);
  }
  return { looks: props.looks.map((look) => useBox(look)) };
});
