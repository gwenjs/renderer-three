import { useActor, useActorPool } from "#gwen/actor";
import { defineScene, onEnter, useScenes, useSystem } from "#gwen/scene";
import { defineSystem, onUpdate } from "#gwen/system";
import { Bare, Body, Custom, Flat, Ghost, Opening, Placed, PooledPool } from "../actors/shots.js";
import { lab } from "../plugins/lab.js";

/** Spawns one actor of each kind when the spec asks, in the middle of the game. */
const Shooter = defineSystem("shooter", () => {
  const [placed, body, flat] = [useActor(Placed), useActor(Body), useActor(Flat)];
  const [bare, custom, ghost] = [useActor(Bare), useActor(Custom), useActor(Ghost)];
  const pool = useActorPool(PooledPool);
  onUpdate(() => {
    if (!lab.shoot) return;
    lab.shoot = false;
    placed.spawn({ at: [3, 2, 1] });
    body.spawn();
    flat.spawn({ at: [3, 2] });
    pool.acquire({ at: [3, 2, 1] });
    bare.spawn();
    custom.spawn();
    ghost.spawn({ at: [3, 2, 1] });
  });
});

export const Range = defineScene("range", () => {
  const opening = useActor(Opening);
  const [placed, body, flat] = [useActor(Placed), useActor(Body), useActor(Flat)];
  const scenes = useScenes();
  useActorPool(PooledPool);
  useSystem(Shooter());
  lab.pause = () => scenes.push("pause");
  lab.back = () => scenes.back();
  lab.spawnHeld = () => {
    placed.spawn({ at: [3, 2, 1] });
    body.spawn();
    flat.spawn({ at: [3, 2] });
  };
  onEnter(() => {
    opening.spawn({ at: [3, 2, 1] });
  });
});
