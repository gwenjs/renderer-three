import { useActor, useActorLookup, useActorPool } from "#gwen/actor";
import { useEngine } from "#gwen/core";
import { defineScene, useScenes } from "#gwen/scene";
import { onUpdate } from "#gwen/system";
import { useThreeObject } from "@gwenjs/renderer-three";
import { preloadImage } from "@gwenjs/renderer-three/visual";
import {
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  ShaderMaterial,
} from "@gwenjs/renderer-three/three";
import { GwenError } from "@gwenjs/schema";
import type { EntityId } from "@gwenjs/schema";
import { Piece, PiecePool } from "../actors/piece.js";
import { lab } from "../plugins/lab.js";

/** The game: the spec asks for what is on it. It sleeps under the cave and is covered by the menu. */
export const Board = defineScene(
  "board",
  () => {
    const engine = useEngine();
    const pieces = useActor(Piece);
    const lookup = useActorLookup(Piece);
    const pool = useActorPool(PiecePool);
    const scenes = useScenes();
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
    const squares = useThreeObject(
      new Mesh(
        new PlaneGeometry(2, 2),
        new ShaderMaterial({
          depthTest: false,
          vertexShader: "void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }",
          fragmentShader: `void main() {
            vec2 at = floor(gl_FragCoord.xy);
            gl_FragColor = vec4(vec3(mod(at.x + at.y, 2.0)), 1.0);
          }`,
        }),
      ),
    ).object;
    squares.visible = false;
    squares.frustumCulled = false;
    lab.chessboard = () => (squares.visible = true);
    lab.add = (props) => made(() => pieces.spawn(props));
    lab.remove = (id) => pieces.despawn(idOf(id));
    lab.change = (id, look, change) => lookup.get(idOf(id))?.looks[look]?.set(change);
    lab.changeImage = (id, image, change) => lookup.get(idOf(id))?.images[image]?.set(change);
    lab.preload = (url) =>
      engine
        .run(() => preloadImage({ kind: "image", key: url, url }))
        .then(
          () => undefined,
          (error: unknown) => (error instanceof GwenError ? error.code : String(error)),
        );
    const errors: string[] = [];
    lab.errors = () => errors;
    engine.errors.on(({ code, context }) => errors.push(`${code} ${String(context?.url)}`));
    const reasons: string[] = [];
    lab.reasons = () => reasons;
    engine.errors.on(({ error }) => reasons.push(String(error)));
    lab.take = (props) => made(() => pool.acquire(props));
    lab.retake = (props) => ids.push(pool.acquire(props)) - 1;
    lab.release = (id) => pool.release(idOf(id));
    lab.plane = (order, z = 0) => {
      plane.visible = true;
      plane.position.z = z;
      plane.renderOrder = order;
    };
    lab.push = (scene) => scenes.push(scene);
    lab.back = () => scenes.back();
    lab.stop = () => engine.stop();
  },
  { keepAlive: true },
);
