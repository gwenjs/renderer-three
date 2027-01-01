// @vitest-environment happy-dom
/** Where a map can be called, and what it refuses (#71). `tests/e2e` reads the drawing. */
import { defineScene } from "#gwen/scene";
import type { BackdropEntry } from "@gwenjs/schema";
import { Raycaster, Vector3 } from "three";
import { afterEach, describe, expect, expectTypeOf, it } from "vitest";
import { useScenery, useTiles } from "../src/backdrop.js";
import type { TilesLook } from "../src/backdrop.js";
import { closeSessions, openSession, startOn } from "./support/host.js";

afterEach(closeSessions);

const LOOK: TilesLook = {
  grid: { tiles: [1, 2], mapWidthTiles: 2, mapHeightTiles: 1 },
  image: { kind: "image", key: "tiles", url: "/tiles.png" },
};

describe("useTiles", () => {
  it("is the one of the contract", () => {
    expectTypeOf(useTiles).toEqualTypeOf<BackdropEntry["useTiles"]>();
    expectTypeOf(useScenery).toEqualTypeOf<BackdropEntry["useScenery"]>();
  });

  it("outside a scene, a system and an actor, throws an error that names it, and leaves nothing in the scene", async () => {
    const session = await openSession();
    const { engine } = session.handle;
    await engine.use(session.plugin());
    expect(() => useTiles(LOOK)).toThrow(
      expect.objectContaining({ message: expect.stringContaining("useTiles") }),
    );
    expect(() => engine.run(() => useTiles(LOOK))).toThrow(
      expect.objectContaining({
        code: "CORE:OUTSIDE_CLEANUP_CONTEXT",
        message: expect.stringContaining("useTiles"),
      }),
    );
    expect(engine.inject("renderer:three").scene.children).toEqual([]);
  });

  it("two engines have each their own map, and a stop takes it out", async () => {
    const sessions = [await openSession(true, 60, true), await openSession(true, 60, true)];
    const scenes = [];
    for (const session of sessions) {
      await session.handle.engine.use(session.plugin());
      await startOn(
        session,
        defineScene("level", () => void useTiles(LOOK)),
      );
      scenes.push(session.handle.engine.inject("renderer:three").scene);
    }
    expect(scenes.map(({ children }) => children.length)).toEqual([1, 1]);
    const ray = new Raycaster(new Vector3(0.5, 0.5, 1), new Vector3(0, 0, -1));
    expect(ray.intersectObjects(scenes), "a map is no object that a ray hits").toEqual([]);
    await sessions[0]?.handle.engine.stop();
    expect(scenes.map(({ children }) => children.length)).toEqual([0, 1]);
  });
});
