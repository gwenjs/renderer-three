// @vitest-environment happy-dom
/** What a sleeping `keepAlive` scene, or a scene under a modal, draws (#15). Real engine, real WASM. */
import { defineActor, definePrefab, useActor, useTransform3D } from "#gwen/actor";
import { onUpdate } from "#gwen/system";
import { defineScene, onEnter } from "#gwen/scene";
import { BoxGeometry, Light, Mesh, MeshBasicMaterial, PointLight } from "three";
import type { Object3D } from "three";
import { afterEach, describe, expect, it } from "vitest";
import { useThree, useThreeObject } from "../src/index.js";
import { probeRenders } from "./support/actors.js";
import { closeSessions, MAIN_CAMERA, navigate, openSession, startOn } from "./support/host.js";
import { disposals } from "./support/scene.js";

afterEach(closeSessions);

const ticks = { count: 0 };

/** An actor bound with `useThree` to the object it is given, that counts its updates. */
const Ticker = defineActor("SleepTicker", definePrefab([]), (props: { object: Object3D }) => {
  useTransform3D();
  useThree().attach(props.object);
  onUpdate(() => {
    ticks.count += 1;
  });
  return {};
});

/** A session with scenes, the renderer and a camera. `drawn()`: the meshes and lights of the last render. */
async function openDrawing() {
  let drawn = new Set<Object3D>();
  const session = await openSession(true, 60, true);
  const { engine } = session.handle;
  const probe = (): void => {
    drawn = new Set();
    engine.inject("renderer:three").scene.traverseVisible((object) => {
      if (object instanceof Mesh || object instanceof Light) drawn.add(object);
    });
  };
  await engine.use(session.plugin(probeRenders(session, probe)));
  engine.inject("cameraManager").set("main", MAIN_CAMERA);
  await engine.use(Ticker.plugin);
  return { session, drawn: () => drawn };
}

const crate = (): Mesh => new Mesh(new BoxGeometry(), new MeshBasicMaterial());

/** A kept World scene that spawns a Ticker for each of `objects` at its first entry. */
function world(objects: Object3D[], factory: () => void = () => {}) {
  return defineScene(
    "World",
    () => {
      const actors = useActor(Ticker);
      factory();
      onEnter((_params, info) => {
        if (info?.fresh !== false) for (const object of objects) actors.spawn({ object });
      });
    },
    { keepAlive: true },
  );
}

describe("a sleeping keepAlive scene", () => {
  it("draws 0 of its useThree actors under a pushed scene with core dormancy alone", async () => {
    const { session, drawn } = await openDrawing();
    await startOn(
      session,
      world([crate(), crate()]),
      defineScene("Dungeon", () => {}),
    );
    expect(drawn().size).toBe(2);
    await navigate(session, (scenes) => scenes.push("Dungeon"));
    expect(drawn().size).toBe(0);
  });

  it("draws 0 of its objects and actors, draws them again after back(), disposes none", async () => {
    const { session, drawn } = await openDrawing();
    const gone = disposals();
    const watched = (): Mesh =>
      new Mesh(gone.watch(new BoxGeometry()), gone.watch(new MeshBasicMaterial()));
    const objects = [new PointLight(), watched()];
    const actors = [watched(), watched()];
    const World = world(actors, () => objects.forEach((object) => useThreeObject(object)));
    await startOn(
      session,
      World,
      defineScene("Dungeon", () => {}),
    );
    const counted = () => ({
      objects: objects.filter((object) => drawn().has(object)).length,
      actors: actors.filter((object) => drawn().has(object)).length,
      disposed: gone.count,
    });
    expect(counted()).toEqual({ objects: 2, actors: 2, disposed: 0 });
    await navigate(session, (scenes) => scenes.push("Dungeon"));
    await session.handle.advance(2, 1 / 60);
    expect(counted()).toEqual({ objects: 0, actors: 0, disposed: 0 });
    await navigate(session, (scenes) => scenes.back());
    expect(counted()).toEqual({ objects: 2, actors: 2, disposed: 0 });
  });

  it("does not bring back after back() an object removed before it slept", async () => {
    const { session, drawn } = await openDrawing();
    const light = new PointLight();
    const World = world([], () => useThreeObject(light).remove());
    await startOn(
      session,
      World,
      defineScene("Dungeon", () => {}),
    );
    await navigate(session, (scenes) => scenes.push("Dungeon"));
    await navigate(session, (scenes) => scenes.back());
    expect(drawn().has(light)).toBe(false);
  });
});

describe("a scene under a modal overlay", () => {
  it("keeps rendering and drawing its objects while its actor updates stop", async () => {
    const { session, drawn } = await openDrawing();
    const [statue, box] = [crate(), crate()];
    const Play = defineScene("Play", () => {
      const actors = useActor(Ticker);
      useThreeObject(statue);
      onEnter(() => {
        actors.spawn({ object: box });
      });
    });
    await startOn(
      session,
      Play,
      defineScene("Pause", () => {}, { overlay: "modal" }),
    );
    await navigate(session, (scenes) => scenes.push("Pause"));
    const [renders, updates] = [session.stub.named("render").length, ticks.count];
    await session.handle.advance(5, 1 / 60);
    expect({
      renders: session.stub.named("render").length - renders,
      updates: ticks.count - updates,
      drawn: [drawn().has(statue), drawn().has(box)],
    }).toEqual({ renders: 5, updates: 0, drawn: [true, true] });
    await navigate(session, (scenes) => scenes.back());
    expect(ticks.count).toBeGreaterThan(updates);
  });
});
