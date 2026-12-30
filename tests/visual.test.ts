// @vitest-environment happy-dom
/** Where the looks can be called, and what they refuse (#28). `tests/e2e` reads the drawing. */
import { defineActor, useActor } from "#gwen/actor";
import { getCurrentScope } from "@gwenjs/kit";
import type { IGwenScope, RenderView } from "@gwenjs/schema";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Mesh } from "../src/three.js";
import type { Scene } from "../src/three.js";
import { preloadImage, useBox, useImage } from "../src/visual.js";
import type { AssetRef, BoxLook, HexColor } from "../src/visual.js";
import { closeSessions, openSession } from "./support/host.js";

afterEach(closeSessions);

const LOOK = { w: 1, h: 1, color: "#fff" } as const;
const IMAGE: AssetRef<"image"> = { kind: "image", key: "hero", url: "/hero.png" };
/** The type sees the `#` only: a value from a file or an editor. */
const DIGITS: HexColor = "#ff0000ff";

/** The corners of the first box, as three.js draws them. */
function corners(scene: Scene): number[] {
  scene.updateMatrixWorld();
  const found: number[] = [];
  scene.traverse((object) => {
    if (object instanceof Mesh) found.push(...object.geometry.getAttribute("position").array);
  });
  return found.slice(0, 8);
}

/** The colour of the first box, as the shader reads it. */
function tone(scene: Scene): number[] {
  scene.updateMatrixWorld();
  const found: number[] = [];
  scene.traverse((object) => {
    if (object instanceof Mesh) found.push(...object.geometry.getAttribute("tone").array);
  });
  return found.slice(0, 4);
}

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

  it.skipIf(!__GWEN_DEV__)(
    "a colour that is not #rgb or #rrggbb throws in development",
    async () => {
      const session = await openSession();
      const { engine } = session.handle;
      await engine.use(session.plugin());
      let box: ReturnType<typeof useBox> | undefined;
      const Box = defineActor("VisualDigits", ({ color }: { color: HexColor }) => {
        box = useBox({ ...LOOK, color });
      });
      await engine.use(Box.plugin);
      const spawn = (color: HexColor) => engine.run(() => useActor(Box).spawn({ color }));
      const refused = expect.objectContaining({
        code: "RENDERER:COLOR_INVALID",
        message: expect.stringContaining(DIGITS),
      });
      expect(() => spawn(DIGITS)).toThrow(refused);
      const { scene } = engine.inject("renderer:three");
      expect(scene.children).toEqual([]);
      spawn("#0f0");
      expect(() => box?.set({ color: DIGITS })).toThrow(refused);
      // The refused colour is not kept: the next `set` works, on the old one.
      box?.set({ opacity: 0.5 });
      expect(tone(scene)).toEqual([0, 1, 0, 0.5]);
    },
  );

  it.skipIf(__GWEN_DEV__)(
    "in production, a colour with more digits keeps its red, green and blue",
    async () => {
      const session = await openSession();
      const { engine } = session.handle;
      await engine.use(session.plugin());
      const Box = defineActor("VisualDigits", () => {
        useBox({ w: 1, h: 1, color: DIGITS });
      });
      await engine.use(Box.plugin);
      engine.run(() => useActor(Box).spawn());
      const { scene } = engine.inject("renderer:three");
      expect(tone(scene)).toEqual([1, 0, 0, 1]);
    },
  );

  // In production only: in development the check of the colour stops it before.
  it.skipIf(__GWEN_DEV__)(
    "a look that cannot be painted leaves nothing in the scene, and gives its pose back",
    async () => {
      const session = await openSession();
      const { engine } = session.handle;
      await engine.use(session.plugin());
      // No type sees it: a look from a file, with no colour.
      const broken: BoxLook = JSON.parse('{ "w": 1, "h": 1 }');
      const Broken = defineActor("VisualBroken", () => {
        useBox(broken);
      });
      await engine.use(Broken.plugin);
      const poses = engine.inject("transform:2d");
      const track = vi.spyOn(poses, "track");
      const release = vi.spyOn(poses, "release");
      expect(() => engine.run(() => useActor(Broken).spawn())).toThrow();
      expect(engine.inject("renderer:three").scene.children).toEqual([]);
      const taken = track.mock.results.map(({ value }) => value);
      expect(taken).toHaveLength(1);
      expect(release.mock.calls.map(([ref]) => ref)).toEqual(taken);
    },
  );

  it("a box is not drawn while the scope of its actor is paused", async () => {
    const session = await openSession();
    const { engine } = session.handle;
    await engine.use(session.plugin());
    let scope: IGwenScope | null = null;
    const Box = defineActor("VisualPaused", () => {
      scope = getCurrentScope();
      useBox({ w: 2, h: 4, color: "#fff" });
    });
    await engine.use(Box.plugin);
    engine.run(() => useActor(Box).spawn());
    const { scene } = engine.inject("renderer:three");
    const drawn = [-1, -2, 1, -2, -1, 2, 1, 2];
    expect(corners(scene)).toEqual(drawn);
    engine.run(() => scope?.pause());
    expect(corners(scene)).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
    engine.run(() => scope?.resume());
    expect(corners(scene)).toEqual(drawn);
  });

  it("a box keeps the look it was given when the game changes that object", async () => {
    const session = await openSession();
    const { engine } = session.handle;
    await engine.use(session.plugin());
    const anchor: [number, number] = [0.5, 0.5];
    const moved: [number, number] = [0, 0.5];
    const shared: BoxLook & { w: number } = { w: 2, h: 4, color: "#fff", anchor };
    let box: ReturnType<typeof useBox> | undefined;
    const Box = defineActor("VisualShared", () => {
      box = useBox(shared);
    });
    await engine.use(Box.plugin);
    engine.run(() => useActor(Box).spawn());
    const { scene } = engine.inject("renderer:three");
    shared.w = 100;
    anchor[0] = 0;
    box?.set({ h: 8 });
    expect(corners(scene)).toEqual([-1, -4, 1, -4, -1, 4, 1, 4]);
    box?.set({ anchor: moved });
    moved[0] = 1;
    box?.set({ h: 4 });
    expect(corners(scene)).toEqual([0, -2, 2, -2, 0, 2, 2, 2]);
  });

  it("with no camera, a viewport is drawn in its own part of the canvas, in device pixels", async () => {
    const session = await openSession();
    const { engine } = session.handle;
    await engine.use(session.plugin());
    const viewports = engine.inject("viewportManager");
    viewports.remove("main");
    // The canvas is 1600 x 1200 device pixels, at ratio 2. WebGL counts from the bottom.
    viewports.set("top", { x: 0, y: 0, width: 1, height: 0.25 });
    viewports.set("low", { x: 0.5, y: 0.25, width: 0.5, height: 0.75 });
    const Box = defineActor("VisualSplit", () => {
      useBox(LOOK);
    });
    await engine.use(Box.plugin);
    engine.run(() => useActor(Box).spawn());
    await session.handle.advance(1, 1 / 60);
    expect(session.stub.named("setViewport").map((call) => call.args)).toEqual([
      [0, 900, 1600, 300],
      [800, 0, 800, 900],
    ]);
  });

  it("with no camera, two halves of 401 pixels take each pixel once, and the rectangles are not made again", async () => {
    const session = await openSession();
    const { engine } = session.handle;
    await engine.use(session.plugin());
    const service = engine.inject("renderer:three");
    const seen: (readonly RenderView["pixelRect"][])[] = [];
    const draw = service.renderViews;
    service.renderViews = (views, alpha) => {
      seen.push(views.map((view) => view.pixelRect));
      draw(views, alpha);
    };
    const viewports = engine.inject("viewportManager");
    viewports.set("main", { x: 0, y: 0, width: 0.5, height: 1 });
    viewports.set("right", { x: 0.5, y: 0, width: 0.5, height: 1 });
    const Box = defineActor("VisualHalves", () => {
      useBox(LOOK);
    });
    await engine.use(Box.plugin);
    engine.run(() => useActor(Box).spawn());
    session.sizes.emit(401, 600, 1);
    await session.handle.advance(2, 1 / 60);
    const [before, after] = seen.slice(-2);
    expect(after).toEqual([
      { x: 0, y: 0, width: 201, height: 600 },
      { x: 201, y: 0, width: 200, height: 600 },
    ]);
    expect(after?.map((rect, i) => rect === before?.[i])).toEqual([true, true]);
  });
});

describe("useImage and preloadImage", () => {
  it("outside an actor, or outside the engine, the error names the function", async () => {
    const session = await openSession();
    const { engine } = session.handle;
    await engine.use(session.plugin());
    expect(() => engine.run(() => useImage({ image: IMAGE }))).toThrow(
      expect.objectContaining({
        code: "CORE:OUTSIDE_ACTOR_CONTEXT",
        message: expect.stringContaining("useImage"),
      }),
    );
    // With no engine at all, the same error as `useBox`.
    expect(() => useImage({ image: IMAGE })).toThrow(
      expect.objectContaining({ code: "CORE:OUTSIDE_ACTOR_CONTEXT" }),
    );
    expect(() => useBox(LOOK)).toThrow(
      expect.objectContaining({ code: "CORE:OUTSIDE_ACTOR_CONTEXT" }),
    );
    await expect(preloadImage(IMAGE)).rejects.toThrow("preloadImage");
  });

  it.skipIf(!__GWEN_DEV__)("a tint that is not #rgb or #rrggbb throws in development", async () => {
    const session = await openSession();
    const { engine } = session.handle;
    await engine.use(session.plugin());
    const Tinted = defineActor("VisualTinted", () => {
      useImage({ image: IMAGE, tint: DIGITS });
    });
    await engine.use(Tinted.plugin);
    expect(() => engine.run(() => useActor(Tinted).spawn())).toThrow(
      expect.objectContaining({
        code: "RENDERER:COLOR_INVALID",
        message: expect.stringContaining(DIGITS),
      }),
    );
    expect(engine.inject("renderer:three").scene.children).toEqual([]);
  });
});
