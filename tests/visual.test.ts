// @vitest-environment happy-dom
/** Where the looks can be called, and what they refuse (#28). `tests/e2e` reads the drawing. */
import {
  defineActor,
  defineActorPool,
  definePrefab,
  onEnable,
  onReset,
  useActor,
  useActorPool,
  useStates,
} from "#gwen/actor";
import { defineComponent, Types } from "#gwen/core";
import { defineScene, onEnter } from "#gwen/scene";
import { hotReplaceActor } from "@gwenjs/core/testing";
import { getCurrentScope } from "@gwenjs/kit";
import type { IGwenScope, RenderView } from "@gwenjs/schema";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Mesh } from "../src/three.js";
import type { Scene } from "../src/three.js";
import { preloadImage, useBox, useImage } from "../src/visual.js";
import type { AssetRef, BoxLook, HexColor, ImageLook } from "../src/visual.js";
import { closeSessions, navigate, openSession, startOn } from "./support/host.js";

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

  it.skipIf(!__GWEN_DEV__)(
    "in development, each wrong number of a look throws with the function, the field and the value, at the call and in set",
    async () => {
      const session = await openSession();
      const { engine } = session.handle;
      await engine.use(session.plugin());
      type Numbers = Partial<Pick<ImageLook, "w" | "h" | "anchor" | "order" | "opacity">> &
        Pick<ImageLook, "frame" | "repeat">;
      let set: ((change: Numbers) => void) | undefined;
      const Drawn = defineActor(
        "VisualNumbers",
        ({ name, look }: { name: "useBox" | "useImage"; look: Numbers }) => {
          ({ set } =
            name === "useBox" ? useBox({ ...LOOK, ...look }) : useImage({ image: IMAGE, ...look }));
        },
      );
      await engine.use(Drawn.plugin);
      const spawn = (name: "useBox" | "useImage", look: Numbers = {}) =>
        engine.run(() => useActor(Drawn).spawn({ name, look }));
      const service = engine.inject("renderer:three");
      const { scene, renderViews } = service;
      const track = vi.spyOn(engine.inject("transform:2d"), "track");
      // The very first look of this renderer, which would prepare its views.
      expect(() => spawn("useBox", { w: Number.NaN })).toThrow("useBox: w is NaN.");
      expect(service.renderViews, "the views are as before").toBe(renderViews);
      const both = ["useBox", "useImage"] as const;
      type Case = readonly [name: "useBox" | "useImage", look: Numbers, fault: string];
      const cases: readonly Case[] = [
        ...both.flatMap((name): Case[] => [
          [name, { w: Number.NaN }, "w is NaN"],
          [name, { h: Number.POSITIVE_INFINITY }, "h is Infinity"],
          [name, { anchor: [Number.NaN, 0.5] }, "anchor.x is NaN"],
          [name, { order: Number.NaN }, "order is NaN"],
          [name, { opacity: Number.NEGATIVE_INFINITY }, "opacity is -Infinity"],
        ]),
        ["useImage", { w: -40 }, "w is -40"],
        ["useImage", { frame: [0, Number.NaN, 20, 10] }, "frame.y is NaN"],
        ["useImage", { frame: [0, 0, 0, 5] }, "frame.w is 0"],
        ["useImage", { repeat: [-20, 10] }, "repeat.w is -20"],
      ];
      for (const [name, look, fault] of cases) {
        const refused = expect.objectContaining({
          code: "RENDERER:LOOK_INVALID",
          message: expect.stringContaining(`${name}: ${fault}.`),
        });
        expect(() => spawn(name, look), `${name} ${fault}`).toThrow(refused);
        expect(scene.children, `${name} ${fault}: nothing is left`).toEqual([]);
        expect(track, `${name} ${fault}: no pose is held`).not.toHaveBeenCalled();
        const id = spawn(name);
        expect(() => set?.(look), `set of ${name}, ${fault}`).toThrow(refused);
        engine.run(() => useActor(Drawn).despawn(id));
        track.mockClear();
      }
    },
  );

  it.skipIf(!__GWEN_DEV__)(
    "a refused set leaves the look as it was, and the next one works",
    async () => {
      const session = await openSession();
      const { engine } = session.handle;
      await engine.use(session.plugin());
      let box: ReturnType<typeof useBox> | undefined;
      const Box = defineActor("VisualKept", () => {
        box = useBox({ w: 40, h: 20, color: "#0f0" });
      });
      await engine.use(Box.plugin);
      engine.run(() => useActor(Box).spawn());
      const { scene } = engine.inject("renderer:three");
      const before = [-20, -10, 20, -10, -20, 10, 20, 10];
      expect(corners(scene)).toEqual(before);
      expect(() => box?.set({ w: Number.NaN, h: 5, opacity: 0.5 })).toThrow("useBox: w is NaN.");
      expect(corners(scene)).toEqual(before);
      expect(tone(scene)).toEqual([0, 1, 0, 1]);
      box?.set({ h: 10 });
      expect(corners(scene)).toEqual([-20, -5, 20, -5, -20, 5, 20, 5]);
    },
  );

  it("a size of 0 draws nothing and a negative side of a box draws it, both with no error", async () => {
    const session = await openSession();
    const { engine } = session.handle;
    await engine.use(session.plugin());
    const errors: unknown[] = [];
    engine.errors.on((error) => errors.push(error));
    let box: ReturnType<typeof useBox> | undefined;
    const Box = defineActor("VisualSides", () => {
      box = useBox({ w: 0, h: 20, color: "#0f0" });
      for (const size of [{ w: 0 }, { h: 0 }]) useImage({ image: IMAGE, ...size }).set(size);
    });
    await engine.use(Box.plugin);
    engine.run(() => useActor(Box).spawn());
    const { scene } = engine.inject("renderer:three");
    expect(corners(scene)).toEqual([0, -10, 0, -10, 0, 10, 0, 10]);
    box?.set({ w: 40, h: 0 });
    expect(corners(scene)).toEqual([-20, 0, 20, 0, -20, 0, 20, 0]);
    box?.set({ w: -40, h: 20 });
    expect(corners(scene)).toEqual([20, -10, -20, -10, 20, 10, -20, 10]);
    expect(errors).toEqual([]);
  });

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

  const DRAWN = [-1, -2, 1, -2, -1, 2, 1, 2];
  const HIDDEN = [0, 0, 0, 0, 0, 0, 0, 0];

  /** An actor with a box, in a pool of one. `setUp` runs in its factory. */
  async function openPool(setUp: (pause: () => void) => void = () => {}) {
    const session = await openSession();
    const { engine } = session.handle;
    await engine.use(session.plugin());
    let scope: IGwenScope | null = null;
    const Shy = defineActor("VisualShy", () => {
      scope = getCurrentScope();
      setUp(() => scope?.pause());
      useBox({ w: 2, h: 4, color: "#fff" });
    });
    const Pool = defineActorPool(Shy, { size: 1 });
    await engine.use(Shy.plugin);
    await engine.use(Pool.plugin);
    const pool = engine.run(() => useActorPool(Pool));
    const { scene } = engine.inject("renderer:three");
    const seen = async () => {
      await session.handle.advance(1, 1 / 60);
      return corners(scene);
    };
    return { pool, seen, resume: () => engine.run(() => scope?.resume()) };
  }

  it.each([
    ["onReset", onReset],
    ["onEnable", onEnable],
  ])(
    "an actor that pauses itself in %s when its pool gives it again is not drawn until it goes on",
    async (_name, hook) => {
      const { pool, seen, resume } = await openPool((pause) => hook(pause));
      const id = pool.acquire();
      expect(await seen(), "its first life").toEqual(DRAWN);
      pool.release(id);
      expect(await seen(), "in its pool").toEqual(HIDDEN);
      pool.acquire();
      expect(await seen(), "paused").toEqual(HIDDEN);
      resume();
      expect(await seen(), "it goes on").toEqual(DRAWN);
    },
  );

  it("an actor that the game resumes in its pool is not drawn until the pool gives it", async () => {
    const { pool, seen, resume } = await openPool();
    pool.release(pool.acquire());
    expect(await seen(), "in its pool").toEqual(HIDDEN);
    resume();
    expect(await seen(), "resumed in its pool").toEqual(HIDDEN);
    pool.acquire();
    expect(await seen(), "taken again").toEqual(DRAWN);
  });

  it("a box that an actor makes while its kept scene wakes is drawn", async () => {
    const session = await openSession(true, 60, true);
    const { engine } = session.handle;
    await engine.use(session.plugin());
    // An actor with no component never reads as asleep with its scene.
    const Life = defineComponent({ name: "VisualGreeting", schema: { left: Types.f32 } });
    const body = definePrefab([{ def: Life, defaults: { left: 1 } }]);
    const Greeter = defineActor("VisualGreeter", body, () => {
      const greet = { enter: () => void useBox({ w: 2, h: 4, color: "#fff" }) };
      const mood = useStates("idle", { idle: {}, greet });
      getCurrentScope()?.onStateChange((_now, before) => {
        if (before === "asleep") mood.go("greet");
      });
    });
    const Level = defineScene(
      "Level",
      () => {
        const greeters = useActor(Greeter);
        onEnter((_params, info) => {
          // It runs again at the wake.
          if (info?.fresh !== false) greeters.spawn();
        });
      },
      { keepAlive: true },
    );
    await startOn(
      session,
      Level,
      defineScene("Menu", () => {}),
    );
    await navigate(session, (scenes) => scenes.push("Menu"));
    await navigate(session, (scenes) => scenes.back());
    expect(corners(engine.inject("renderer:three").scene)).toEqual(DRAWN);
  });

  // In production there is no hot reload.
  it.skipIf(!__GWEN_DEV__)(
    "an actor that waits in its pool under a modal is not drawn after a hot reload",
    async () => {
      const session = await openSession(true, 60, true);
      const { engine } = session.handle;
      await engine.use(session.plugin());
      // An actor with no component never reads as waiting in its pool.
      const Life = defineComponent({ name: "VisualLife", schema: { left: Types.f32 } });
      const make = () =>
        defineActor("VisualPooled", definePrefab([{ def: Life, defaults: { left: 1 } }]), () => {
          useBox({ w: 2, h: 4, color: "#fff" });
        });
      const Pooled = make();
      const Pool = defineActorPool(Pooled, { size: 1 });
      await engine.use(Pooled.plugin);
      await engine.use(Pool.plugin);
      // The scene owns the actors that it takes: they are covered with it.
      let level: IGwenScope | null = null;
      const Level = defineScene("Level", () => {
        level = getCurrentScope();
      });
      await startOn(
        session,
        Level,
        defineScene("Pause", () => {}, { overlay: "modal" }),
      );
      const pool = engine.run(() => useActorPool(Pool));
      const take = () => engine.run(() => level?.run(() => pool.acquire()));
      const { scene } = engine.inject("renderer:three");
      const id = take();
      if (id === undefined) throw new Error("the scene has no scope");
      expect(corners(scene), "taken").toEqual(DRAWN);
      await navigate(session, (scenes) => scenes.push("Pause"));
      pool.release(id);
      await session.handle.advance(1, 1 / 60);
      expect(corners(scene), "given back").toEqual(HIDDEN);
      await hotReplaceActor(Pooled, make());
      await session.handle.advance(1, 1 / 60);
      expect(corners(scene), "after the hot reload").toEqual(HIDDEN);
      await navigate(session, (scenes) => scenes.back());
      expect(corners(scene), "the modal is closed").toEqual(HIDDEN);
      take();
      expect(corners(scene), "taken again").toEqual(DRAWN);
    },
  );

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

  it("a picture that does not load is named short when its url holds the file, and by its url else", async () => {
    const session = await openSession();
    const { engine } = session.handle;
    await engine.use(session.plugin());
    /** Its url holds its file: a long one, that ends with `last`. */
    const embedded = (last: string): AssetRef<"image"> => ({
      kind: "image",
      key: "data",
      url: `data:image/png;base64,${"A".repeat(5000)}${last}`,
    });
    const images = [embedded("1"), embedded("2"), IMAGE];
    const errors: { readonly message: string; readonly context?: unknown }[] = [];
    engine.errors.on((event) => errors.push(event));
    const Broken = defineActor("VisualBroken", (image: AssetRef<"image">) => {
      useImage({ image });
    });
    await engine.use(Broken.plugin);
    // happy-dom loads no file: the size of each picture is 0, and the loader refuses it.
    for (const image of images) engine.run(() => useActor(Broken).spawn(image));
    await vi.waitFor(() => expect(errors).toHaveLength(3));
    const [one, two, plain] = errors.map(({ message }) => message);
    const short = /^The picture "data:image\/png \(\d+ characters, [\da-f]{6}\)" is not drawn\.$/;
    expect(one).toMatch(short);
    expect(two).toMatch(short);
    expect(one).not.toBe(two);
    expect(plain).toBe('The picture "/hero.png" is not drawn.');
    // For a program: the whole url.
    expect(errors.map(({ context }) => context)).toEqual(images.map(({ url }) => ({ url })));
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
