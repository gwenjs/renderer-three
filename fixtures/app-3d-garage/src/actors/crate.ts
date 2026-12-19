import { defineActor, definePrefab, useTransform3D } from "#gwen/actor";
import { BoxGeometry, Mesh, MeshBasicMaterial } from "three";
import { useThree } from "../../../../src/index.js";

/** A box with its own geometry and material, `x` units along the axis. */
export const Crate = defineActor("GarageCrate", definePrefab([]), (props: { x: number }) => {
  useTransform3D().setPosition(props.x, 0, 0);
  useThree().attach(new Mesh(new BoxGeometry(), new MeshBasicMaterial({ color: 0xff8800 })));
  return {};
});
