// @vitest-environment happy-dom
/** Where `useBox` can be called (#28). The drawing is in `tests/e2e/boxes.pw.ts`. */
import { defineActor, useActor } from "#gwen/actor";
import { afterEach, describe, expect, it } from "vitest";
import { Mesh } from "../src/three.js";
import { useBox } from "../src/visual.js";
import type { HexColor } from "../src/visual.js";
import { closeSessions, openSession } from "./support/host.js";

afterEach(closeSessions);

const LOOK = { w: 1, h: 1, color: "#fff" } as const;

describe("useBox", () => {
  it("outside the factory of an actor, throws a context error that names useBox", async () => {
    const session = await openSession();
    await session.handle.engine.use(session.plugin());
    expect(() => session.handle.engine.run(() => useBox(LOOK))).toThrow(
      expect.objectContaining({
        code: "CORE:OUTSIDE_ACTOR_CONTEXT",
        message: expect.stringContaining("useBox"),
      }),
    );
  });

  it("with no ThreeRendererPlugin, throws CORE:PLUGIN_NOT_FOUND that names renderer:three", async () => {
    const session = await openSession();
    const Box = defineActor("VisualBox", () => {
      useBox(LOOK);
    });
    await session.handle.engine.use(Box.plugin);
    expect(() => session.handle.engine.run(() => useActor(Box).spawn())).toThrow(
      expect.objectContaining({
        code: "CORE:PLUGIN_NOT_FOUND",
        message: expect.stringContaining("renderer:three"),
      }),
    );
  });

  it("set after the end of the actor does nothing", async () => {
    const session = await openSession();
    const { engine } = session.handle;
    await engine.use(session.plugin());
    let box: ReturnType<typeof useBox> | undefined;
    const Box = defineActor("VisualGone", () => {
      box = useBox(LOOK);
    });
    await engine.use(Box.plugin);
    const id = engine.run(() => useActor(Box).spawn());
    const { scene } = engine.inject("renderer:three");
    expect(scene.children).toHaveLength(1);
    engine.destroyEntity(id);
    box?.set({ order: 5, color: "#000" });
    expect(scene.children).toHaveLength(0);
  });

  it("a colour typed HexColor with more digits keeps its red, green and blue", async () => {
    const session = await openSession();
    const { engine } = session.handle;
    await engine.use(session.plugin());
    // The type sees the `#` only: a value from a file or an editor.
    const color: HexColor = "#ff0000ff";
    const Box = defineActor("VisualDigits", () => {
      useBox({ w: 1, h: 1, color });
    });
    await engine.use(Box.plugin);
    engine.run(() => useActor(Box).spawn());
    const { scene } = engine.inject("renderer:three");
    scene.updateMatrixWorld();
    const tones: number[] = [];
    scene.traverse((object) => {
      if (object instanceof Mesh) tones.push(...object.geometry.getAttribute("tone").array);
    });
    expect(tones.slice(0, 4)).toEqual([1, 0, 0, 1]);
  });
});
