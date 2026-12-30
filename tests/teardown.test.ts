// @vitest-environment happy-dom
import { BoxGeometry, DataTexture, Mesh, MeshBasicMaterial, Object3D } from "three";
import { afterEach, describe, expect, it } from "vitest";
import { useActor } from "#gwen/actor";
import { defineScene, onEnter } from "#gwen/scene";
import { startScenes } from "@gwenjs/core/testing";
import { installMover, Mover3DActor, spawnMover } from "./support/actors.js";
import { closeSessions, MAIN_CAMERA, openSession } from "./support/host.js";
import { disposals, inScene } from "./support/scene.js";

afterEach(closeSessions);

const FRAME = 1 / 60;

describe("teardown", () => {
  it("stop disposes the renderer, every geometry, material and texture, and removes the canvas", async () => {
    const session = await openSession();
    const { engine } = session.handle;
    await engine.use(session.plugin());
    const texture = new DataTexture(new Uint8Array([255, 0, 0, 255]), 1, 1);
    const geometry = new BoxGeometry();
    const material = new MeshBasicMaterial({ map: texture });
    const disposed = { geometry: 0, material: 0, texture: 0 };
    geometry.addEventListener("dispose", () => (disposed.geometry += 1));
    material.addEventListener("dispose", () => (disposed.material += 1));
    texture.addEventListener("dispose", () => (disposed.texture += 1));
    engine
      .inject("renderer:three")
      .scene.add(new Mesh(geometry, material), new Mesh(geometry, material));
    await session.handle.advance(1, FRAME);
    expect(session.container.querySelectorAll("canvas")).toHaveLength(1);
    await session.handle.dispose();
    expect(disposed).toEqual({ geometry: 1, material: 1, texture: 1 });
    expect(session.stub.named("dispose")).toHaveLength(1);
    expect(session.stub.named("forceContextLoss")).toHaveLength(1);
    expect(session.container.querySelectorAll("canvas")).toHaveLength(0);
  });

  it("two engines keep separate canvases; stopping one leaves the other rendering", async () => {
    const a = await openSession();
    const b = await openSession();
    for (const session of [a, b]) {
      await session.handle.engine.use(session.plugin());
      session.handle.engine.inject("cameraManager").set("main", MAIN_CAMERA);
      await session.handle.advance(1, FRAME);
    }
    expect(a.handle.engine.inject("renderer:three").scene).not.toBe(
      b.handle.engine.inject("renderer:three").scene,
    );
    await a.handle.dispose();
    expect(a.container.querySelectorAll("canvas")).toHaveLength(0);
    expect(b.container.querySelectorAll("canvas")).toHaveLength(1);
    const before = b.stub.named("render").length;
    await b.handle.advance(2, FRAME);
    expect(b.stub.named("render")).toHaveLength(before + 2);
  });

  it("unuse then use again mounts a new canvas", async () => {
    const session = await openSession();
    const { engine } = session.handle;
    await engine.use(session.plugin());
    await session.handle.advance(1, FRAME);
    const first = session.container.querySelector("canvas");
    expect(first).not.toBeNull();
    await engine.unuse("@gwenjs/renderer-three");
    expect(session.stub.named("dispose")).toHaveLength(1);
    expect(session.stub.named("forceContextLoss")).toHaveLength(1);
    expect(first?.isConnected).toBe(false);
    expect(engine.inject("layerManager").has("renderer:three")).toBe(false);
    await engine.use(session.plugin());
    const second = session.container.querySelector("canvas");
    expect(second).not.toBe(first);
    expect(second?.isConnected).toBe(true);
  });

  it.skipIf(!__GWEN_DEV__)("the zero-view warning is written again after a re-mount", async () => {
    const session = await openSession();
    await session.handle.engine.use(session.plugin());
    const service = session.handle.engine.inject("renderer:three");
    service.scene.add(new Object3D());
    for (const mount of [1, 2]) {
      service.mount(session.container);
      service.renderViews([], 1);
      service.renderViews([], 1);
      expect(session.warnings, `after mount ${mount}`).toHaveLength(mount);
      service.unmount();
    }
  });

  it("stop disposes the resources of an attached object and detaches the handle", async () => {
    const session = await openSession();
    const { engine } = session.handle;
    await engine.use(session.plugin());
    await installMover(session);
    const texture = new DataTexture(new Uint8Array([255, 0, 0, 255]), 1, 1);
    const geometry = new BoxGeometry();
    const material = new MeshBasicMaterial({ map: texture });
    const disposed = { geometry: 0, material: 0, texture: 0 };
    geometry.addEventListener("dispose", () => (disposed.geometry += 1));
    material.addEventListener("dispose", () => (disposed.material += 1));
    texture.addEventListener("dispose", () => (disposed.texture += 1));
    const { mover } = spawnMover(session, {
      options: { pose: "transform2d" },
      object: new Mesh(geometry, material),
    });
    await session.handle.advance(1, FRAME);
    await session.handle.dispose();
    expect(disposed).toEqual({ geometry: 1, material: 1, texture: 1 });
    expect(mover.three.object).toBeNull();
  });

  it("unmount detaches every attached object and a later mount does not write their poses", async () => {
    const session = await openSession();
    const { engine } = session.handle;
    await engine.use(session.plugin());
    await installMover(session);
    const object = new Object3D();
    let calls = 0;
    const { mover } = spawnMover(session, {
      options: {
        pose: () => {
          calls += 1;
        },
      },
      object,
    });
    const service = engine.inject("renderer:three");
    engine.inject("cameraManager").set("main", MAIN_CAMERA);
    await session.handle.advance(1, FRAME);
    expect(mover.three.object).toBe(object);
    expect(calls).toBe(1);
    service.unmount();
    expect(mover.three.object).toBeNull();
    expect(inScene(service.scene, object)).toBe(false);
    service.mount(session.container);
    calls = 0;
    await session.handle.advance(2, FRAME);
    expect(calls).toBe(0);
  });

  it("stop disposes once a geometry that an attached object and an object added to the scene share", async () => {
    const session = await openSession();
    const { engine } = session.handle;
    await engine.use(session.plugin());
    await installMover(session);
    const geometry = new BoxGeometry();
    const disposed = { geometry: 0 };
    geometry.addEventListener("dispose", () => (disposed.geometry += 1));
    engine.inject("renderer:three").scene.add(new Mesh(geometry, new MeshBasicMaterial()));
    spawnMover(session, { object: new Mesh(geometry, new MeshBasicMaterial()) });
    await session.handle.advance(1, FRAME);
    await session.handle.dispose();
    expect(disposed).toEqual({ geometry: 1 });
  });

  it("stop after a scene made objects disposes each resource exactly once, on each of two engines", async () => {
    const counts: { geometry: number; material: number }[] = [];
    for (const name of ["first", "second"]) {
      const session = await openSession(true, 60, true);
      const { engine } = session.handle;
      await engine.use(session.plugin());
      await installMover(session);
      const disposed = { geometry: 0, material: 0 };
      counts.push(disposed);
      const Hangar = defineScene(`Hangar-${name}`, () => {
        const movers = useActor(Mover3DActor);
        onEnter(() => {
          const geometry = new BoxGeometry();
          const material = new MeshBasicMaterial();
          geometry.addEventListener("dispose", () => (disposed.geometry += 1));
          material.addEventListener("dispose", () => (disposed.material += 1));
          movers.spawn({ object: new Mesh(geometry, material) });
          movers.spawn({ object: new Mesh(geometry, material) });
        });
      });
      await startScenes(engine, (registry) => registry.register(Hangar), `Hangar-${name}`);
      await session.handle.advance(1, FRAME);
    }
    await closeSessions();
    expect(counts).toEqual([
      { geometry: 1, material: 1 },
      { geometry: 1, material: 1 },
    ]);
  });
});

describe("a stop after the end of an actor that shares its resources with an object added to the scene", () => {
  /** An actor and an object of the scene with one geometry, one material and one texture, drawn once. */
  async function sharing(owned = false) {
    const session = await openSession(true, 60, owned);
    const { engine } = session.handle;
    await engine.use(session.plugin());
    await installMover(session);
    engine.inject("cameraManager").set("main", MAIN_CAMERA);
    const gone = { geometry: disposals(), material: disposals(), texture: disposals() };
    const map = gone.texture.watch(new DataTexture(new Uint8Array([255, 0, 0, 255]), 1, 1));
    const material = gone.material.watch(new MeshBasicMaterial({ map }));
    const geometry = gone.geometry.watch(new BoxGeometry());
    engine.inject("renderer:three").scene.add(new Mesh(geometry, material));
    const object = new Mesh(geometry, material);
    let despawn = (): void => {};
    if (owned) {
      const Hangar = defineScene("Hangar", () => {
        const movers = useActor(Mover3DActor);
        onEnter(() => void movers.spawn({ object }));
      });
      await startScenes(engine, (registry) => registry.register(Hangar), "Hangar");
    } else despawn = spawnMover(session, { object }).despawn;
    await session.handle.advance(1, FRAME);
    expect(session.stub.named("render")).toHaveLength(1);
    /** The `dispose` events of the geometry, of the material and of the texture. */
    const counts = () => [gone.geometry.count, gone.material.count, gone.texture.count];
    return { session, despawn, counts };
  }

  it("a despawn just before the stop: each one is disposed once", async () => {
    const { session, despawn, counts } = await sharing();
    despawn();
    expect(counts()).toEqual([1, 1, 1]);
    await session.handle.dispose();
    expect(counts()).toEqual([1, 1, 1]);
  });

  it("an actor of a scene, which ends in the stop: each one is disposed once", async () => {
    const { session, counts } = await sharing(true);
    await session.handle.dispose();
    expect(counts()).toEqual([1, 1, 1]);
  });

  it("a picture with no active camera draws nothing: each one is disposed once", async () => {
    const { session, despawn, counts } = await sharing();
    despawn();
    session.handle.engine.inject("cameraManager").set("main", { ...MAIN_CAMERA, active: false });
    await session.handle.advance(1, FRAME);
    expect(session.stub.named("render")).toHaveLength(1);
    await session.handle.dispose();
    expect(counts()).toEqual([1, 1, 1]);
  });

  it("a picture drawn after the despawn takes them back: the stop disposes each one again", async () => {
    const { session, despawn, counts } = await sharing();
    despawn();
    await session.handle.advance(1, FRAME);
    expect(session.stub.named("render")).toHaveLength(2);
    expect(counts()).toEqual([1, 1, 1]);
    await session.handle.dispose();
    expect(counts()).toEqual([2, 2, 2]);
  });
});

describe("an object still attached with `dispose: false`", () => {
  it.each([
    ["a stop ends its actor first, so it disposes nothing", "stop", 0],
    ["an unuse of the renderer ends no actor, so it disposes both resources", "unuse", 2],
  ] as const)("%s", async (_, end, expected) => {
    const session = await openSession();
    const { engine } = session.handle;
    await engine.use(session.plugin());
    await installMover(session);
    const gone = disposals();
    const object = new Mesh(gone.watch(new BoxGeometry()), gone.watch(new MeshBasicMaterial()));
    const { mover } = spawnMover(session, { options: { dispose: false }, object });
    await session.handle.advance(1, FRAME);
    expect(mover.three.object).toBe(object);
    if (end === "stop") await engine.stop();
    else await engine.unuse("@gwenjs/renderer-three");
    expect(gone.count).toBe(expected);
    expect(object.parent).toBeNull();
  });
});
