import { defineActor, defineActorPool, useTransform, useTransform3D } from "#gwen/actor";
import { useDynamicBody } from "@gwenjs/physics3d";
import { Mesh, MeshBasicMaterial, SphereGeometry } from "three";
import { useThree } from "../../../../src/index.js";
import type { ThreeActorOptions } from "../../../../src/index.js";
import { noteDraws } from "../plugins/lab.js";

/** Attach a ball that notes where three.js draws it. */
function ball(kind: string, pose?: ThreeActorOptions["pose"]): Mesh {
  const mesh = new Mesh(new SphereGeometry(0.3, 8, 6), new MeshBasicMaterial());
  // Also noted when the camera does not see it.
  mesh.frustumCulled = false;
  noteDraws(kind, mesh);
  useThree(pose === undefined ? {} : { pose }).attach(mesh);
  return mesh;
}

export const Placed = defineActor(() => {
  useTransform3D();
  ball("at");
});

/** No collider: the bodies of two spawns stand at one place and must not push each other. */
export const Body = defineActor(() => {
  useDynamicBody({ initialPosition: { x: 3, y: 2, z: 1 } });
  ball("body");
});

export const Flat = defineActor(() => {
  useTransform();
  ball("flat", "transform2d");
});

export const Pooled = defineActor(() => {
  useTransform3D();
  ball("pooled");
});
export const PooledPool = defineActorPool(Pooled, { size: 8 });

export const Bare = defineActor(() => {
  ball("bare");
});

export const Custom = defineActor(() => {
  ball("custom", (anchor) => anchor.position.set(3, 2, 1));
});

/** Hidden by the game when it is made. */
export const Ghost = defineActor(() => {
  useTransform3D();
  ball("ghost").visible = false;
});

export const Opening = defineActor(() => {
  useTransform3D();
  ball("opening");
});
