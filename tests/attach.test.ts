// @vitest-environment happy-dom
import { BoxGeometry, DataTexture, Group, Mesh, MeshBasicMaterial, Object3D } from "three";
import { afterEach, describe, expect, it } from "vitest";
import { GwenRendererThreeError } from "../src/errors.js";
import {
  installMover,
  probeRenders,
  spawnBare,
  spawnMover,
  spawnMover3D,
} from "./support/actors.js";
import { closeSessions, MAIN_CAMERA, openSession } from "./support/host.js";
import type { Session } from "./support/host.js";
import { countInScene, inScene, worldPose } from "./support/scene.js";

afterEach(closeSessions);

const FRAME = 1 / 60;

/** A session with the renderer, one active camera and the test actor installed. */
async function openScene(options?: Parameters<typeof probeRenders>[1], physicsHz = 60) {
  const session = await openSession(true, physicsHz);
  const { engine } = session.handle;
  await engine.use(session.plugin(options === undefined ? {} : probeRenders(session, options)));
  engine.inject("cameraManager").set("main", MAIN_CAMERA);
  await installMover(session);
  return session;
}

/** The three.js scene of the renderer of `session`. */
function sceneOf(session: Session) {
  return session.handle.engine.inject("renderer:three").scene;
}

/** Every component agrees to 5 digits: a decomposed world matrix is not bit-exact. */
function expectClose(actual: readonly number[], expected: readonly number[]): void {
  expect(actual).toHaveLength(expected.length);
  expected.forEach((value, index) => expect(actual[index]).toBeCloseTo(value, 5));
}

describe("useThree poses", () => {
  it("transform2d pose follows the transform:2d read after advance", async () => {
    const object = new Object3D();
    const seen: number[][] = [];
    const session = await openScene(() => seen.push(worldPose(object).position));
    const { mover } = spawnMover(session, { options: { pose: "transform2d" }, object });
    mover.transform.setPosition(3, 4);
    await session.handle.advance(1, FRAME);
    expect(seen).toHaveLength(1);
    expectClose(seen[0] ?? [], [3, 4, 0]);
  });

  it("transform2d pose writes the Z rotation and the XY scale and leaves Z scale at 1", async () => {
    const object = new Object3D();
    const session = await openScene();
    const { mover } = spawnMover(session, { options: { pose: "transform2d" }, object });
    mover.transform.rotateTo(Math.PI / 2);
    mover.transform.scaleTo(2, 3);
    await session.handle.advance(1, FRAME);
    const world = worldPose(object);
    expectClose(world.quaternion, [0, 0, Math.SQRT1_2, Math.SQRT1_2]);
    expectClose(world.scale, [2, 3, 1]);
  });

  it("transform2d pose equals the interpolated transform:2d read in the same render", async () => {
    const object = new Object3D();
    const xs: number[] = [];
    const session = await openScene(() => xs.push(worldPose(object).position[0] ?? NaN));
    spawnMover(session, { options: { pose: "transform2d" }, object, drift: true });
    await session.handle.advance(10, FRAME / 2);
    const expected = [0, 0, 0, 0, 0.5, 1, 1.5, 2, 2.5, 3];
    expect(xs).toHaveLength(expected.length);
    expected.forEach((value, index) => expect(xs[index]).toBeCloseTo(value, 5));
  });

  it("a pose callback replaces the transform pose", async () => {
    const object = new Object3D();
    const session = await openScene();
    const { mover } = spawnMover(session, {
      options: { pose: (anchor) => anchor.position.set(7, 8, 9) },
      object,
    });
    mover.transform.setPosition(3, 4);
    await session.handle.advance(2, FRAME);
    expectClose(worldPose(object).position, [7, 8, 9]);
  });

  it("a pose callback runs once per render with the attached object", async () => {
    const object = new Object3D();
    const calls: Object3D[][] = [];
    const session = await openScene();
    spawnMover(session, {
      options: { pose: (anchor, target) => calls.push([anchor, target]) },
      object,
    });
    await session.handle.advance(3, FRAME);
    expect(calls).toHaveLength(3);
    for (const [anchor, target] of calls) {
      expect(anchor).toBe(object.parent);
      expect(target).toBe(object);
    }
  });

  it("an attached object follows its pose while there is no active camera", async () => {
    const object = new Object3D();
    const session = await openSession();
    await session.handle.engine.use(session.plugin());
    await installMover(session);
    const { mover } = spawnMover(session, { options: { pose: "transform2d" }, object });
    mover.transform.setPosition(5, 6);
    await session.handle.advance(1, FRAME);
    expect(session.stub.named("render")).toHaveLength(0);
    expectClose(worldPose(object).position, [5, 6, 0]);
  });

  it("an object whose entity has no transform node is left where it is", async () => {
    const object = new Object3D();
    object.position.set(9, 9, 9);
    const session = await openScene();
    const handle = spawnBare(session, { options: { pose: "transform2d" }, object });
    expect(handle.object).toBe(object);
    await session.handle.advance(2, FRAME);
    expect(object.position.toArray()).toEqual([9, 9, 9]);
  });

  it("an object attached after the first frame is posed on its first render at physicsHz 0", async () => {
    const object = new Object3D();
    const xs: number[] = [];
    const session = await openScene(() => xs.push(worldPose(object).position[0] ?? NaN), 0);
    const { mover } = spawnMover(session, { options: { pose: "transform2d" } });
    mover.transform.setPosition(3, 4);
    await session.handle.advance(1, FRAME);
    mover.three.attach(object);
    expect(mover.three.object).toBe(object);
    await session.handle.advance(1, FRAME);
    expect(xs).toEqual([0, 3]);
  });

  it("two engines drive their own objects from their own transforms", async () => {
    const a = await openScene();
    const b = await openScene();
    const first = new Object3D();
    const second = new Object3D();
    spawnMover(a, { options: { pose: "transform2d" }, object: first }).mover.transform.setPosition(
      1,
      1,
    );
    spawnMover(b, { options: { pose: "transform2d" }, object: second }).mover.transform.setPosition(
      2,
      2,
    );
    await a.handle.advance(1, FRAME);
    await b.handle.advance(1, FRAME);
    expectClose(worldPose(first).position, [1, 1, 0]);
    expectClose(worldPose(second).position, [2, 2, 0]);
  });
});

describe("useThree transform3d poses", () => {
  it("transform3d is the default pose and follows the transform:3d read after advance", async () => {
    const object = new Object3D();
    const seen: number[][] = [];
    const session = await openScene(() => seen.push(worldPose(object).position));
    const { mover } = spawnMover3D(session, { object });
    mover.transform.setPosition(1, 2, 3);
    await session.handle.advance(1, FRAME);
    expect(seen).toHaveLength(1);
    expectClose(seen[0] ?? [], [1, 2, 3]);
  });

  it("transform3d pose writes the quaternion and the three scale axes", async () => {
    const object = new Object3D();
    const session = await openScene();
    const { mover } = spawnMover3D(session, { object, options: { pose: "transform3d" } });
    const half = Math.PI / 6;
    const [qx, qy, qz, qw] = [
      (2 / 7) * Math.sin(half),
      (3 / 7) * Math.sin(half),
      (6 / 7) * Math.sin(half),
      Math.cos(half),
    ];
    mover.transform.setRotation(qx, qy, qz, qw);
    mover.transform.setScale(2, 3, 4);
    await session.handle.advance(1, FRAME);
    const world = worldPose(object);
    expectClose(world.quaternion, [qx, qy, qz, qw]);
    expectClose(world.scale, [2, 3, 4]);
  });

  it("transform3d pose equals the interpolated transform:3d read in the same render", async () => {
    const object = new Object3D();
    const xs: number[] = [];
    const session = await openScene(() => xs.push(worldPose(object).position[0] ?? NaN));
    spawnMover3D(session, { object, drift: true });
    await session.handle.advance(10, FRAME / 2);
    const expected = [0, 0, 0, 0, 0.5, 1, 1.5, 2, 2.5, 3];
    expect(xs).toHaveLength(expected.length);
    expected.forEach((value, index) => expect(xs[index]).toBeCloseTo(value, 5));
  });

  it("transform3d pose interpolates the rotation with a normalised lerp on the shorter arc", async () => {
    const object = new Object3D();
    const zs: number[] = [];
    const ws: number[] = [];
    const session = await openScene(() => {
      const { quaternion } = worldPose(object);
      zs.push(quaternion[2] ?? NaN);
      ws.push(quaternion[3] ?? NaN);
    });
    spawnMover3D(session, { object, quarterTurn: true });
    await session.handle.advance(6, FRAME / 2);
    const eighth = Math.PI / 8;
    expect(zs).toHaveLength(6);
    expect(zs[4]).toBeCloseTo(Math.sin(eighth), 4);
    expect(ws[4]).toBeCloseTo(Math.cos(eighth), 4);
    expect(zs[5]).toBeCloseTo(Math.SQRT1_2, 4);
    expect(ws[5]).toBeCloseTo(Math.SQRT1_2, 4);
  });

  it("an object whose entity has no 3D node is left where it is", async () => {
    const moved = new Object3D();
    const withTransform2d = new Object3D();
    const bare = new Object3D();
    withTransform2d.position.set(9, 9, 9);
    bare.position.set(8, 8, 8);
    const session = await openScene();
    spawnMover3D(session, { object: moved }).mover.transform.setPosition(1, 2, 3);
    spawnMover(session, { object: withTransform2d }).mover.transform.setPosition(5, 6);
    spawnBare(session, { object: bare });
    await session.handle.advance(2, FRAME);
    expectClose(worldPose(moved).position, [1, 2, 3]);
    expect(withTransform2d.position.toArray()).toEqual([9, 9, 9]);
    expect(bare.position.toArray()).toEqual([8, 8, 8]);
  });

  it("a transform3d object attached after the first frame is posed on its next render at physicsHz 0", async () => {
    const object = new Object3D();
    const xs: number[] = [];
    const session = await openScene(() => xs.push(worldPose(object).position[0] ?? NaN), 0);
    const { mover } = spawnMover3D(session);
    mover.transform.setPosition(3, 4, 5);
    await session.handle.advance(1, FRAME);
    mover.three.attach(object);
    expect(mover.three.object).toBe(object);
    await session.handle.advance(1, FRAME);
    expect(xs).toEqual([0, 3]);
  });

  it("a transform3d object attached again after detach follows the pose again", async () => {
    const object = new Object3D();
    const session = await openScene();
    const { mover } = spawnMover3D(session, { object });
    mover.transform.setPosition(1, 2, 3);
    await session.handle.advance(1, FRAME);
    expectClose(worldPose(object).position, [1, 2, 3]);
    mover.three.detach();
    mover.transform.setPosition(4, 5, 6);
    mover.three.attach(object);
    await session.handle.advance(2, FRAME);
    expectClose(worldPose(object).position, [4, 5, 6]);
  });

  it("a transform2d actor and a transform3d actor are posed in the same render", async () => {
    const flat = new Object3D();
    const solid = new Object3D();
    const session = await openScene();
    spawnMover(session, {
      options: { pose: "transform2d" },
      object: flat,
    }).mover.transform.setPosition(5, 6);
    spawnMover3D(session, { object: solid }).mover.transform.setPosition(1, 2, 3);
    await session.handle.advance(1, FRAME);
    expectClose(worldPose(flat).position, [5, 6, 0]);
    expectClose(worldPose(solid).position, [1, 2, 3]);
  });

  it("two engines drive their own transform3d objects from their own poses", async () => {
    const a = await openScene();
    const b = await openScene();
    const first = new Object3D();
    const second = new Object3D();
    spawnMover3D(a, { object: first }).mover.transform.setPosition(1, 1, 1);
    spawnMover3D(b, { object: second }).mover.transform.setPosition(2, 2, 2);
    await a.handle.advance(1, FRAME);
    await b.handle.advance(1, FRAME);
    expectClose(worldPose(first).position, [1, 1, 1]);
    expectClose(worldPose(second).position, [2, 2, 2]);
  });
});

describe("useThree local transform", () => {
  it("transform3d pose keeps the local position of the object as an offset from the entity pose", async () => {
    const object = new Object3D();
    object.position.set(0, -0.5, 0);
    const session = await openScene();
    const { mover } = spawnMover3D(session, { object });
    mover.transform.setPosition(1, 2, 3);
    await session.handle.advance(1, FRAME);
    expect(object.position.toArray()).toEqual([0, -0.5, 0]);
    expectClose(worldPose(object).position, [1, 1.5, 3]);
  });

  it("transform3d pose composes the local rotation and scale under the entity rotation and scale", async () => {
    const object = new Object3D();
    object.position.set(1, 0, 0);
    object.rotation.z = Math.PI / 4;
    object.scale.set(2, 2, 2);
    const session = await openScene();
    const { mover } = spawnMover3D(session, { object });
    mover.transform.setRotation(0, 0, Math.SQRT1_2, Math.SQRT1_2);
    mover.transform.setScale(3, 3, 3);
    await session.handle.advance(1, FRAME);
    expect(object.scale.toArray()).toEqual([2, 2, 2]);
    expect(object.rotation.z).toBeCloseTo(Math.PI / 4, 5);
    const world = worldPose(object);
    expectClose(world.position, [0, 3, 0]);
    expectClose(world.scale, [6, 6, 6]);
    const turn = (Math.PI / 2 + Math.PI / 4) / 2;
    expectClose(world.quaternion, [0, 0, Math.sin(turn), Math.cos(turn)]);
  });

  it("transform2d pose keeps the local transform of the object", async () => {
    const object = new Object3D();
    object.position.set(1, 0, 0.25);
    object.rotation.z = Math.PI / 4;
    object.scale.set(1, 1, 2);
    const session = await openScene();
    const { mover } = spawnMover(session, { options: { pose: "transform2d" }, object });
    mover.transform.setPosition(3, 4);
    mover.transform.rotateTo(Math.PI / 2);
    mover.transform.scaleTo(2, 2);
    await session.handle.advance(1, FRAME);
    expect(object.position.toArray()).toEqual([1, 0, 0.25]);
    expect(object.rotation.z).toBeCloseTo(Math.PI / 4, 5);
    expect(object.scale.toArray()).toEqual([1, 1, 2]);
    const world = worldPose(object);
    expectClose(world.position, [3, 6, 0.25]);
    expectClose(world.scale, [2, 2, 2]);
    const turn = (Math.PI / 2 + Math.PI / 4) / 2;
    expectClose(world.quaternion, [0, 0, Math.sin(turn), Math.cos(turn)]);
  });

  it("a local transform set after attach is kept at every render", async () => {
    const object = new Object3D();
    const locals: number[][] = [];
    const worlds: number[][] = [];
    const session = await openScene(() => {
      locals.push(object.position.toArray());
      worlds.push(worldPose(object).position);
    });
    const { mover } = spawnMover3D(session, { object });
    object.position.set(0, 5, 0);
    mover.transform.setPosition(1, 1, 1);
    await session.handle.advance(2, FRAME);
    expect(locals).toEqual([
      [0, 5, 0],
      [0, 5, 0],
    ]);
    expect(worlds).toHaveLength(2);
    for (const world of worlds) expectClose(world, [1, 6, 1]);
  });

  it("two actors keep their own local offsets and their own poses", async () => {
    const first = new Object3D();
    const second = new Object3D();
    first.position.set(0, -0.5, 0);
    second.position.set(10, 0, 0);
    const session = await openScene();
    spawnMover3D(session, { object: first }).mover.transform.setPosition(1, 2, 3);
    spawnMover3D(session, { object: second }).mover.transform.setPosition(0, 0, 5);
    await session.handle.advance(2, FRAME);
    expect(first.position.toArray()).toEqual([0, -0.5, 0]);
    expect(second.position.toArray()).toEqual([10, 0, 0]);
    expectClose(worldPose(first).position, [1, 1.5, 3]);
    expectClose(worldPose(second).position, [10, 0, 5]);
  });

  it("detach leaves the local transform of the object untouched and the object out of the scene", async () => {
    const object = new Object3D();
    object.position.set(0, -0.5, 0);
    const session = await openScene();
    const { mover } = spawnMover3D(session, { object });
    mover.transform.setPosition(1, 2, 3);
    await session.handle.advance(1, FRAME);
    mover.three.detach();
    expect(object.position.toArray()).toEqual([0, -0.5, 0]);
    expect(object.parent).toBeNull();
    expect(inScene(sceneOf(session), object)).toBe(false);
  });

  it("an object attached again after detach follows the pose again with its local offset", async () => {
    const object = new Object3D();
    object.position.set(0, -0.5, 0);
    const session = await openScene();
    const { mover } = spawnMover3D(session, { object });
    mover.transform.setPosition(1, 2, 3);
    await session.handle.advance(1, FRAME);
    expectClose(worldPose(object).position, [1, 1.5, 3]);
    mover.three.detach();
    mover.transform.setPosition(4, 5, 6);
    mover.three.attach(object);
    await session.handle.advance(2, FRAME);
    expect(object.position.toArray()).toEqual([0, -0.5, 0]);
    expectClose(worldPose(object).position, [4, 4.5, 6]);
  });

  it("detach, despawn and unmount leave no holder in the scene", async () => {
    const session = await openScene();
    const service = session.handle.engine.inject("renderer:three");
    const before = service.scene.children.length;
    const expectHolder = (object: Object3D) => {
      expect(object.parent).toBeInstanceOf(Group);
      expect(object.parent?.parent).toBe(service.scene);
      expect(service.scene.children).toHaveLength(before + 1);
    };
    const detached = new Object3D();
    const first = spawnMover3D(session, { object: detached });
    expectHolder(detached);
    first.mover.three.detach();
    expect(service.scene.children).toHaveLength(before);
    const despawned = new Object3D();
    const second = spawnMover3D(session, { object: despawned });
    expectHolder(despawned);
    session.handle.engine.run(() => second.despawn());
    expect(service.scene.children).toHaveLength(before);
    const unmounted = new Object3D();
    spawnMover3D(session, { object: unmounted });
    expectHolder(unmounted);
    await session.handle.advance(1, FRAME);
    service.unmount();
    expect(service.scene.children).toHaveLength(before);
  });

  it("a pose callback receives the holder and the attached object", async () => {
    const object = new Object3D();
    const calls: unknown[][] = [];
    const session = await openScene();
    spawnMover(session, { options: { pose: (...args) => calls.push(args) }, object });
    await session.handle.advance(2, FRAME);
    expect(calls).toHaveLength(2);
    for (const args of calls) {
      expect(args[0]).toBe(object.parent);
      expect(args[1]).toBe(object);
    }
  });

  it("a pose callback places the holder and keeps the local offset of the object", async () => {
    const object = new Object3D();
    object.position.set(0, -0.5, 0);
    const session = await openScene();
    spawnMover(session, { options: { pose: (anchor) => anchor.position.set(7, 8, 9) }, object });
    await session.handle.advance(2, FRAME);
    expect(object.position.toArray()).toEqual([0, -0.5, 0]);
    expectClose(worldPose(object).position, [7, 7.5, 9]);
  });
});

describe("useThree attach and detach", () => {
  it("attaching an object adds it to the scene and exposes it as the handle object", async () => {
    const object = new Object3D();
    const session = await openScene();
    const { mover } = spawnMover(session, { options: { pose: "transform2d" }, object });
    expect(mover.three.object).toBe(object);
    expect(inScene(sceneOf(session), object)).toBe(true);
  });

  it("attach replaces the previous object of the handle", async () => {
    const first = new Object3D();
    const second = new Object3D();
    const session = await openScene();
    const { mover } = spawnMover(session, { options: { pose: "transform2d" }, object: first });
    mover.three.attach(second);
    const scene = sceneOf(session);
    expect(inScene(scene, first)).toBe(false);
    expect(inScene(scene, second)).toBe(true);
    expect(scene.children).toHaveLength(1);
    expect(mover.three.object).toBe(second);
  });

  it("attaching the same object twice to one handle keeps it attached once", async () => {
    const object = new Object3D();
    const session = await openScene();
    const { mover } = spawnMover(session, { options: { pose: "transform2d" }, object });
    mover.three.attach(object);
    expect(mover.three.object).toBe(object);
    expect(countInScene(sceneOf(session), object)).toBe(1);
  });

  it.skipIf(!__GWEN_DEV__)(
    "zero views with an attached object logs one warning per mount",
    async () => {
      const session = await openSession();
      await session.handle.engine.use(session.plugin());
      await installMover(session);
      spawnMover(session, { options: { pose: "transform2d" }, object: new Object3D() });
      await session.handle.advance(3, FRAME);
      expect(session.warnings).toHaveLength(1);
      expect(session.warnings[0]).toContain("no active camera view");
    },
  );

  it("detach removes the object from the scene and does not dispose it", async () => {
    const texture = new DataTexture(new Uint8Array([255, 0, 0, 255]), 1, 1);
    const geometry = new BoxGeometry();
    const material = new MeshBasicMaterial({ map: texture });
    const object = new Mesh(geometry, material);
    const disposed = { geometry: 0, material: 0, texture: 0 };
    geometry.addEventListener("dispose", () => (disposed.geometry += 1));
    material.addEventListener("dispose", () => (disposed.material += 1));
    texture.addEventListener("dispose", () => (disposed.texture += 1));
    const session = await openScene();
    const { mover } = spawnMover(session, { options: { pose: "transform2d" }, object });
    expect(inScene(sceneOf(session), object)).toBe(true);
    mover.three.detach();
    expect(mover.three.object).toBeNull();
    expect(inScene(sceneOf(session), object)).toBe(false);
    expect(disposed).toEqual({ geometry: 0, material: 0, texture: 0 });
  });

  it("destroying the actor removes the object and disposes its geometry and material", async () => {
    const geometry = new BoxGeometry();
    const material = new MeshBasicMaterial();
    const object = new Mesh(geometry, material);
    const disposed = { object: 0, geometry: 0, material: 0 };
    object.addEventListener("dispose", () => (disposed.object += 1));
    geometry.addEventListener("dispose", () => (disposed.geometry += 1));
    material.addEventListener("dispose", () => (disposed.material += 1));
    const session = await openScene();
    const spawned = spawnMover(session, { options: { pose: "transform2d" }, object });
    expect(inScene(sceneOf(session), object)).toBe(true);
    session.handle.engine.run(() => spawned.despawn());
    expect(inScene(sceneOf(session), object)).toBe(false);
    expect(object.parent).toBeNull();
    expect(disposed).toEqual({ object: 0, geometry: 1, material: 1 });
  });

  it("an object freed by detach can be attached to another actor", async () => {
    const object = new Object3D();
    const session = await openScene();
    const first = spawnMover(session, { options: { pose: "transform2d" }, object });
    first.mover.three.detach();
    const second = spawnMover(session, { options: { pose: "transform2d" } });
    second.mover.three.attach(object);
    expect(second.mover.three.object).toBe(object);
  });
});

describe("OBJECT_ALREADY_ATTACHED", () => {
  it("attaching one Object3D to two actors throws RENDERER_THREE:OBJECT_ALREADY_ATTACHED", async () => {
    const object = new Object3D();
    const session = await openScene();
    const first = spawnMover(session, { options: { pose: "transform2d" }, object });
    const second = spawnMover(session, { options: { pose: "transform2d" } });
    let caught: unknown;
    try {
      second.mover.three.attach(object);
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(GwenRendererThreeError);
    expect(caught).toMatchObject({
      code: "RENDERER_THREE:OBJECT_ALREADY_ATTACHED",
      composable: "ThreeActorHandle.attach",
    });
    expect(String(caught instanceof Error ? caught.message : "").split("\n")[0]).toBe(
      `[ThreeActorHandle.attach()] This Object3D is already attached to entity ${first.id}.`,
    );
    expect(second.mover.three.object).toBeNull();
  });
});
