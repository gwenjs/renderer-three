import { useActor } from "#gwen/actor";
import { defineScene, onEnter } from "#gwen/scene";
import { useService } from "#gwen/system";
import { Pair } from "../actors/pair.js";

/** One actor, 100 units on the right of the camera and 50 under it. */
export const PairScene = defineScene("pair", () => {
  const pairs = useActor(Pair);
  useService("cameraManager").set("main", {
    worldTransform: { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 } },
    projection: { type: "orthographic", zoom: 1, near: -1000, far: 1000 },
    viewportId: "main",
    active: true,
    priority: 0,
  });
  onEnter(() => void pairs.spawn());
});
