// @vitest-environment happy-dom
/** GPU resources of an attached object are released when its actor ends (#14). Real engine, real WASM. */
import { useActor } from "#gwen/actor";
import { defineScene, onEnter, useScenes } from "#gwen/scene";
import { startScenes } from "@gwenjs/core/testing";
import { BoxGeometry, DataTexture, Mesh, MeshBasicMaterial, Object3D } from "three";
import { afterEach, describe, expect, it } from "vitest";
import type { ThreeActorHandle } from "../src/index.js";
import { installMover, Mover3DActor, spawnMover3D } from "./support/actors.js";
import { closeSessions, openSession } from "./support/host.js";
import type { Session } from "./support/host.js";

afterEach(closeSessions);

const FRAME = 1 / 60;

/** How many resources were made, and how many `dispose` events they fired. */
interface Tally {
  made: number;
  disposed: number;
}

interface DisposeTarget {
  addEventListener(type: "dispose", listener: () => void): void;
}

function tally(): { readonly n: Tally; watch<T extends DisposeTarget>(target: T): T } {
  const n: Tally = { made: 0, disposed: 0 };
  return {
    n,
    watch(target) {
      n.made += 1;
      target.addEventListener("dispose", () => {
        n.disposed += 1;
      });
      return target;
    },
  };
}

/** A box mesh whose geometry, material and material texture are each counted. */
function countedCrate(geo: ReturnType<typeof tally>, mat = tally(), tex = tally()): Mesh {
  const material = mat.watch(
    new MeshBasicMaterial({
      map: tex.watch(new DataTexture(new Uint8Array([255, 0, 0, 255]), 1, 1)),
    }),
  );
  return new Mesh(geo.watch(new BoxGeometry()), material);
}

/** Navigate the scene runtime of `session` to `name`. */
async function go(session: Session, name: string): Promise<void> {
  const result = await session.handle.engine.run(() => useScenes()).replace(name);
  expect(result.ok, `replace("${name}")`).toBe(true);
  await session.handle.advance(1, FRAME);
}

describe("an actor that ends releases the GPU resources of its object", () => {
  it("leaving a scene disposes every geometry, material and texture of its 3 crates, again after a re-entry", async () => {
    const session = await openSession(true, 60, true);
    const { engine } = session.handle;
    await engine.use(session.plugin());
    await installMover(session);
    const geo = tally();
    const mat = tally();
    const tex = tally();
    const Garage = defineScene("Garage", () => {
      const crates = useActor(Mover3DActor);
      onEnter(() => {
        for (let i = 0; i < 3; i += 1) crates.spawn({ object: countedCrate(geo, mat, tex) });
        // Zero resources: an empty object has nothing to dispose.
        crates.spawn({ object: new Object3D() });
      });
    });
    const Street = defineScene("Street", () => {});
    await startScenes(
      engine,
      (registry) => {
        registry.register(Garage);
        registry.register(Street);
      },
      "Garage",
    );
    await session.handle.advance(1, FRAME);
    const scene = engine.inject("renderer:three").scene;
    expect(scene.children).toHaveLength(4);
    await go(session, "Street");
    expect({ geo: geo.n, mat: mat.n, tex: tex.n }).toEqual({
      geo: { made: 3, disposed: 3 },
      mat: { made: 3, disposed: 3 },
      tex: { made: 3, disposed: 3 },
    });
    expect(scene.children).toHaveLength(0);
    await go(session, "Garage");
    await go(session, "Street");
    expect(geo.n).toEqual({ made: 6, disposed: 6 });
  });
});

describe("a geometry shared by two actors", () => {
  it("survives the first despawn, is disposed once with the last user, and is attached again after", async () => {
    const session = await openSession();
    const { engine } = session.handle;
    await engine.use(session.plugin());
    await installMover(session);
    const geo = tally();
    const mat = tally();
    const shared = geo.watch(new BoxGeometry());
    const material = mat.watch(new MeshBasicMaterial());
    const first = spawnMover3D(session, { object: new Mesh(shared, material) });
    const second = spawnMover3D(session, { object: new Mesh(shared, material) });
    await session.handle.advance(1, FRAME);
    first.despawn();
    await session.handle.advance(1, FRAME);
    const service = engine.inject("renderer:three");
    expect({
      geo: geo.n.disposed,
      mat: mat.n.disposed,
      children: service.scene.children.length,
    }).toEqual({
      geo: 0,
      mat: 0,
      children: 1,
    });
    second.despawn();
    await session.handle.advance(1, FRAME);
    expect({
      geo: geo.n.disposed,
      mat: mat.n.disposed,
      children: service.scene.children.length,
    }).toEqual({
      geo: 1,
      mat: 1,
      children: 0,
    });
    const again = new Mesh(shared, material);
    const third = spawnMover3D(session, { object: again });
    await session.handle.advance(1, FRAME);
    expect(third.mover.three.object).toBe(again);
    expect(service.scene.children).toHaveLength(1);
    expect(Object.keys(shared.attributes).length).toBeGreaterThan(0);
    third.despawn();
    await session.handle.advance(1, FRAME);
    expect(geo.n).toEqual({ made: 1, disposed: 2 });
  });
});

describe("opting out", () => {
  it("`dispose: false` disposes nothing at scope end; an explicit detach() never disposes, twice", async () => {
    const session = await openSession();
    const { engine } = session.handle;
    await engine.use(session.plugin());
    await installMover(session);
    const kept = tally();
    const taken = tally();
    const plain = tally();
    const keep = spawnMover3D(session, {
      object: countedCrate(kept),
      options: { dispose: false },
    });
    const take = spawnMover3D(session, { object: countedCrate(taken) });
    const normal = spawnMover3D(session, { object: countedCrate(plain) });
    await session.handle.advance(1, FRAME);
    const handle: ThreeActorHandle = take.mover.three;
    handle.detach();
    handle.detach();
    expect(handle.object).toBeNull();
    keep.despawn();
    take.despawn();
    normal.despawn();
    await session.handle.advance(1, FRAME);
    expect({ kept: kept.n, taken: taken.n, plain: plain.n }).toEqual({
      kept: { made: 1, disposed: 0 },
      taken: { made: 1, disposed: 0 },
      plain: { made: 1, disposed: 1 },
    });
    expect(engine.inject("renderer:three").scene.children).toHaveLength(0);
  });

  it("an explicit dispose() frees what no other attached object uses; a second dispose() or detach() is a no-op", async () => {
    const session = await openSession();
    const { engine } = session.handle;
    await engine.use(session.plugin());
    await installMover(session);
    const geo = tally();
    const own = tally();
    const shared = geo.watch(new BoxGeometry());
    const first = spawnMover3D(session, {
      object: new Mesh(shared, own.watch(new MeshBasicMaterial())),
    });
    const other = spawnMover3D(session, { object: new Mesh(shared, new MeshBasicMaterial()) });
    await session.handle.advance(1, FRAME);
    const handle: ThreeActorHandle = first.mover.three;
    expect(handle).toHaveProperty("dispose");
    handle.dispose();
    expect({ geo: geo.n.disposed, own: own.n.disposed, object: handle.object }).toEqual({
      geo: 0,
      own: 1,
      object: null,
    });
    handle.dispose();
    handle.detach();
    first.despawn();
    await session.handle.advance(1, FRAME);
    expect({ geo: geo.n.disposed, own: own.n.disposed }).toEqual({ geo: 0, own: 1 });
    other.despawn();
    await session.handle.advance(1, FRAME);
    expect(geo.n).toEqual({ made: 1, disposed: 1 });
  });
});

describe("the use counts of the service", () => {
  it("release() frees a retained resource with its last user and leaves a never-retained one alone", async () => {
    const session = await openSession();
    const { engine } = session.handle;
    await engine.use(session.plugin());
    const service = engine.inject("renderer:three");
    expect(service).toHaveProperty("resources");
    const held = tally();
    const foreign = tally();
    const mesh = countedCrate(held);
    service.resources.retain(mesh);
    service.resources.retain(mesh);
    service.resources.release(mesh, true);
    expect(held.n.disposed).toBe(0);
    service.resources.release(mesh, true);
    expect(held.n.disposed).toBe(1);
    service.resources.release(countedCrate(foreign), true);
    expect(foreign.n).toEqual({ made: 1, disposed: 0 });
  });
});
