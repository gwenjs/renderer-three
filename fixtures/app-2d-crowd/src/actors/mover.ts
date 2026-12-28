import { defineActor, useEntityId, useTransform } from "#gwen/actor";
import { onUpdate } from "#gwen/system";
import { useThree } from "@gwenjs/renderer-three";
import { Mesh, MeshBasicMaterial, PlaneGeometry } from "@gwenjs/renderer-three/three";
import { useBox } from "@gwenjs/renderer-three/visual";

/** `boxes`: `useBox`. `each`: one mesh for each actor. `one`: the scene draws them all in one mesh. */
export type Draw = "boxes" | "each" | "one";

const shape = new PlaneGeometry(4, 4);
const paint = new MeshBasicMaterial({
  color: 0x00ff00,
  side: 2,
  transparent: true,
  forceSinglePass: true,
});

/** An actor that moves at every step. */
export const Mover = defineActor("Mover", ({ index, draw }: { index: number; draw: Draw }) => {
  const id = useEntityId();
  const transform = useTransform();
  let time = index;
  onUpdate(() => {
    time += 0.01;
    transform.setPosition(Math.cos(time) * 300, Math.sin(time * 1.3) * 200);
  });
  if (draw === "boxes") useBox({ w: 4, h: 4, color: "#0f0", order: index % 4 });
  if (draw === "each") useThree({ pose: "transform2d" }).attach(new Mesh(shape, paint));
  return { id };
});
