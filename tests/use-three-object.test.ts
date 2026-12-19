// @vitest-environment happy-dom
/** `useThreeObject`: a three.js object owned by the calling scope (#15). Real engine, real WASM. */
import { defineScene, onEnter } from "#gwen/scene";
import { BoxGeometry, DirectionalLight, Mesh, MeshBasicMaterial } from "three";
import type { Object3D, Scene } from "three";
import { afterEach, describe, expect, it } from "vitest";
import { useThreeObject } from "../src/index.js";
import type { ThreeObjectHandle, ThreeObjectOptions } from "../src/index.js";
import { closeSessions, navigate, openSession, startOn } from "./support/host.js";
import type { Session } from "./support/host.js";
import { disposals, inScene } from "./support/scene.js";

afterEach(closeSessions);

/** How many lights are in `scene`, at any depth. */
function lights(scene: Scene): number {
  let count = 0;
  scene.traverse((object) => {
    if (object instanceof DirectionalLight) count += 1;
  });
  return count;
}

async function openScenes(): Promise<{ session: Session; scene: Scene }> {
  const session = await openSession(true, 60, true);
  await session.handle.engine.use(session.plugin());
  return { session, scene: session.handle.engine.inject("renderer:three").scene };
}

const go = (session: Session, name: string) => navigate(session, (scenes) => scenes.replace(name));

/** Enter `Garage` 3 times through `Street`: the lights before, in the garage at each entry, after. */
async function enterThreeTimes(garage: () => void) {
  const { session, scene } = await openScenes();
  const before = lights(scene);
  await startOn(
    session,
    defineScene("Garage", garage),
    defineScene("Street", () => {}),
  );
  const counts = [lights(scene)];
  for (let i = 0; i < 2; i += 1) {
    await go(session, "Street");
    await go(session, "Garage");
    counts.push(lights(scene));
  }
  await go(session, "Street");
  return { before, counts, left: lights(scene) };
}

/** A Garage scene that owns `objects`, entered once; its handles; Street to leave it. */
async function ownInGarage(objects: Object3D[], options?: ThreeObjectOptions) {
  const { session, scene } = await openScenes();
  const handles: ThreeObjectHandle[] = [];
  const Garage = defineScene("Garage", () => {
    for (const object of objects) handles.push(useThreeObject(object, options));
  });
  await startOn(
    session,
    Garage,
    defineScene("Street", () => {}),
  );
  return { session, scene, handles, leave: () => go(session, "Street") };
}

describe("useThreeObject in a scene", () => {
  it("in onEnter: 1 light after 3 entries, 0 after leaving", async () => {
    const garage = () => onEnter(() => void useThreeObject(new DirectionalLight()));
    expect(await enterThreeTimes(garage)).toEqual({ before: 0, counts: [1, 1, 1], left: 0 });
  });

  it("in the scene factory: 1 light after 3 entries, 0 after leaving", async () => {
    const garage = () => void useThreeObject(new DirectionalLight());
    expect(await enterThreeTimes(garage)).toEqual({ before: 0, counts: [1, 1, 1], left: 0 });
  });

  it("returns a handle whose object is the given one, in the scene", async () => {
    const light = new DirectionalLight();
    const { scene, handles } = await ownInGarage([light]);
    expect({
      objects: handles.map((handle) => handle.object),
      inScene: inScene(scene, light),
    }).toEqual({
      objects: [light],
      inScene: true,
    });
  });
});

describe("useThreeObject outside a scope", () => {
  it("throws a context error before the object is added to the scene", async () => {
    const { session, scene } = await openScenes();
    const light = new DirectionalLight();
    expect(() => session.handle.engine.run(() => useThreeObject(light))).toThrow(
      expect.objectContaining({
        code: "CORE:OUTSIDE_CLEANUP_CONTEXT",
        message: expect.stringContaining("useThreeObject"),
      }),
    );
    expect(inScene(scene, light)).toBe(false);
  });
});

describe("useThreeObject release paths", () => {
  it("`dispose: false` leaves the scene at scope end and disposes nothing", async () => {
    const kept = disposals();
    const crate = new Mesh(kept.watch(new BoxGeometry()), kept.watch(new MeshBasicMaterial()));
    const { scene, leave } = await ownInGarage([crate], { dispose: false });
    expect(inScene(scene, crate)).toBe(true);
    await leave();
    expect({ inScene: inScene(scene, crate), disposed: kept.count }).toEqual({
      inScene: false,
      disposed: 0,
    });
  });

  it("remove() never disposes, even at scope end; a second remove() is a no-op", async () => {
    const removed = disposals();
    const crate = new Mesh(
      removed.watch(new BoxGeometry()),
      removed.watch(new MeshBasicMaterial()),
    );
    const { scene, handles, leave } = await ownInGarage([crate]);
    expect(inScene(scene, crate)).toBe(true);
    for (const handle of handles) {
      handle.remove();
      handle.remove();
    }
    expect(inScene(scene, crate)).toBe(false);
    await leave();
    expect(removed.count).toBe(0);
  });

  it("dispose() frees what nobody else uses, once; a shared geometry waits for its last user", async () => {
    const [shared, own] = [disposals(), disposals()];
    const geometry = shared.watch(new BoxGeometry());
    const crate = new Mesh(geometry, own.watch(new MeshBasicMaterial()));
    const { scene, handles, leave } = await ownInGarage([crate, new Mesh(geometry)]);
    expect(inScene(scene, crate)).toBe(true);
    const [first] = handles;
    first?.dispose();
    first?.dispose();
    first?.remove();
    expect({ inScene: inScene(scene, crate), own: own.count, shared: shared.count }).toEqual({
      inScene: false,
      own: 1,
      shared: 0,
    });
    await leave();
    expect({ own: own.count, shared: shared.count }).toEqual({ own: 1, shared: 1 });
  });
});
