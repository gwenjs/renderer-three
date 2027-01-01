import { useActor, useActorLookup, useActorPool } from "#gwen/actor";
import { useEngine } from "#gwen/core";
import { defineScene, useScenes } from "#gwen/scene";
import { onUpdate } from "#gwen/system";
import { buildTilemapPhysicsChunks } from "@gwenjs/physics2d/tilemap";
import { preloadImage } from "@gwenjs/renderer-three/visual";
import { GwenError } from "@gwenjs/schema";
import type { EntityId } from "@gwenjs/schema";
import { Decor, DecorPool } from "../actors/decor.js";
import { lab } from "../plugins/lab.js";
import type { Sides } from "../plugins/lab.js";
import { asked } from "./cave.js";

/** The game: the spec asks for what is in it. It sleeps under the cave and is covered by the menu. */
export const Level = defineScene(
  "level",
  () => {
    const engine = useEngine();
    const decors = useActor(Decor);
    const lookup = useActorLookup(Decor);
    const pool = useActorPool(DecorPool);
    const scenes = useScenes();
    const ids: EntityId[] = [];
    const idOf = (id: number): EntityId => {
      const found = ids[id];
      if (found === undefined) throw new Error(`no decor ${id}`);
      return found;
    };
    // An actor made between two frames belongs to no scene: make them in a frame of this one.
    const waiting: (() => void)[] = [];
    onUpdate(() => {
      lab.step?.();
      for (const make of waiting.splice(0)) make();
    });
    const made = (make: () => EntityId): Promise<number | string> =>
      new Promise((done) =>
        waiting.push(() => {
          try {
            done(ids.push(make()) - 1);
          } catch (error) {
            done(error instanceof GwenError ? `${error.code} ${error.message}` : String(error));
          }
        }),
      );
    lab.add = (props) => made(() => decors.spawn(props));
    lab.remove = (id) => decors.despawn(idOf(id));
    lab.move = (id, x, y) => lookup.get(idOf(id))?.move(x, y);
    lab.solid = async (look) => {
      await lab.add?.({ tiles: [look] });
      const { chunks, chunkSizeTiles, tileSizePx } = buildTilemapPhysicsChunks(look.grid);
      const side = chunkSizeTiles * tileSizePx;
      return chunks.flatMap(({ chunkX, chunkY, colliders }) =>
        colliders.map(({ hw = 0, hh = 0, offsetX = 0, offsetY = 0 }): Sides => {
          const x = look.at[0] + chunkX * side + offsetX;
          const y = look.at[1] + chunkY * side + offsetY;
          return [x - hw, y - hh, x + hw, y + hh];
        }),
      );
    };
    lab.take = (props) => made(() => pool.acquire(props));
    lab.release = (id) => pool.release(idOf(id));
    lab.set = (id, tiles, change) => lookup.get(idOf(id))?.tiles[tiles]?.set(change);
    lab.preload = (url) => engine.run(() => preloadImage({ kind: "image", key: url, url }));
    const errors: string[] = [];
    engine.errors.on(({ code, message }) => errors.push(`${code} ${message}`));
    lab.errors = () => errors;
    lab.push = async (looks) => {
      asked.looks = looks;
      return (await scenes.push("cave")).ok;
    };
    lab.cover = async () => (await scenes.push("menu")).ok;
    lab.hold = (id) => {
      const scope = lookup.get(idOf(id))?.scope;
      if (!scope) throw new Error(`no decor ${id}`);
      scope.pause();
      // The lookup does not find a paused actor.
      lab.goOn = () => scope.resume();
    };
    lab.back = async () => (await scenes.back()).ok;
  },
  { keepAlive: true },
);
