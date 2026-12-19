// @vitest-environment happy-dom
/** What a sleeping `keepAlive` scene, or a scene under a modal, draws (#15). Real engine, real WASM. */
import { defineActor, definePrefab, useActor, useTransform3D } from "#gwen/actor";
import { onUpdate } from "#gwen/system";
import { defineScene, onEnter } from "#gwen/scene";
import { BoxGeometry, Light, Mesh, MeshBasicMaterial } from "three";
import type { Object3D } from "three";
import { afterEach, describe, expect, it } from "vitest";
import { useThree } from "../src/index.js";
import { probeRenders } from "./support/actors.js";
import { closeSessions, MAIN_CAMERA, navigate, openSession, startOn } from "./support/host.js";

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
});
