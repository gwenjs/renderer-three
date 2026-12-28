import { useActor, useActorLookup } from "#gwen/actor";
import { useEngine } from "#gwen/core";
import { defineScene } from "#gwen/scene";
import { onUpdate } from "#gwen/system";
import { useThreeObject } from "@gwenjs/renderer-three";
import { Mesh, MeshBasicMaterial, PlaneGeometry } from "@gwenjs/renderer-three/three";
import type { EntityId } from "@gwenjs/schema";
import { Piece } from "../actors/piece.js";
import { lab } from "../plugins/lab.js";

/** The game: the spec asks for what is on it. */
export const Board = defineScene("board", () => {
  const engine = useEngine();
  const pieces = useActor(Piece);
  const lookup = useActorLookup(Piece);
  const ids: EntityId[] = [];
  const idOf = (id: number): EntityId => {
    const found = ids[id];
    if (found === undefined) throw new Error(`no piece ${id}`);
    return found;
  };
  // An actor made between two frames belongs to no scene: make them in a frame of this one.
  const asked: (() => void)[] = [];
  onUpdate(() => {
    for (const make of asked.splice(0)) make();
  });
  const made = (make: () => EntityId): Promise<number> =>
    new Promise((done) => asked.push(() => done(ids.push(make()) - 1)));
  const plane = useThreeObject(
    new Mesh(
      new PlaneGeometry(60, 60),
      // Sorted with the looks by its order: an opaque object is always drawn before them.
      new MeshBasicMaterial({ color: 0xff0000, side: 2, transparent: true }),
    ),
  ).object;
  plane.visible = false;
  lab.add = (props) => made(() => pieces.spawn(props));
  lab.remove = (id) => pieces.despawn(idOf(id));
  lab.change = (id, look, change) => lookup.get(idOf(id))?.looks[look]?.set(change);
  lab.plane = (order) => {
    plane.visible = true;
    plane.renderOrder = order;
  };
  lab.stop = () => engine.stop();
});
