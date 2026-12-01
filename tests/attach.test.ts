// @vitest-environment happy-dom
import { BoxGeometry, DataTexture, Mesh, MeshBasicMaterial, Object3D } from "three";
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

describe("useThree poses", () => {
  it("transform2d pose follows the transform:2d read after advance", async () => {
    const object = new Object3D();
    const seen: number[][] = [];
    const session = await openScene(() => seen.push(object.position.toArray()));
    const { mover } = spawnMover(session, { options: { pose: "transform2d" }, object });
    mover.transform.setPosition(3, 4);
    await session.handle.advance(1, FRAME);
    expect(seen).toHaveLength(1);
    expect(seen[0]).toEqual([3, 4, 0]);
  });

  it("transform2d pose writes the Z rotation and the XY scale and leaves Z scale at 1", async () => {
    const object = new Object3D();
    const session = await openScene();
    const { mover } = spawnMover(session, { options: { pose: "transform2d" }, object });
    mover.transform.rotateTo(Math.PI / 2);
    mover.transform.scaleTo(2, 3);
    await session.handle.advance(1, FRAME);
    expect(object.rotation.x).toBe(0);
    expect(object.rotation.y).toBe(0);
    expect(object.rotation.z).toBeCloseTo(Math.PI / 2, 5);
    expect(object.scale.toArray()).toEqual([2, 3, 1]);
  });

  it("transform2d pose equals the interpolated transform:2d read in the same render", async () => {
    const object = new Object3D();
    const xs: number[] = [];
    const session = await openScene(() => xs.push(object.position.x));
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
      options: { pose: (target) => target.position.set(7, 8, 9) },
      object,
    });
    mover.transform.setPosition(3, 4);
    await session.handle.advance(2, FRAME);
    expect(object.position.toArray()).toEqual([7, 8, 9]);
  });

  it("a pose callback runs once per render with the attached object", async () => {
    const object = new Object3D();
    const calls: Object3D[] = [];
    const session = await openScene();
    spawnMover(session, { options: { pose: (target) => calls.push(target) }, object });
    await session.handle.advance(3, FRAME);
    expect(calls).toEqual([object, object, object]);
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
    expect(object.position.toArray()).toEqual([5, 6, 0]);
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
    const session = await openScene(() => xs.push(object.position.x), 0);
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
    expect(first.position.toArray()).toEqual([1, 1, 0]);
    expect(second.position.toArray()).toEqual([2, 2, 0]);
  });
});

describe("useThree transform3d poses", () => {
  it("transform3d is the default pose and follows the transform:3d read after advance", async () => {
    const object = new Object3D();
    const seen: number[][] = [];
    const session = await openScene(() => seen.push(object.position.toArray()));
    const { mover } = spawnMover3D(session, { object });
    mover.transform.setPosition(1, 2, 3);
    await session.handle.advance(1, FRAME);
    expect(seen).toHaveLength(1);
    expect(seen[0]).toEqual([1, 2, 3]);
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
    const [x, y, z, w] = object.quaternion.toArray();
    expect(x).toBeCloseTo(qx, 5);
    expect(y).toBeCloseTo(qy, 5);
    expect(z).toBeCloseTo(qz, 5);
    expect(w).toBeCloseTo(qw, 5);
    expect(object.scale.toArray()).toEqual([2, 3, 4]);
  });

  it("transform3d pose equals the interpolated transform:3d read in the same render", async () => {
    const object = new Object3D();
    const xs: number[] = [];
    const session = await openScene(() => xs.push(object.position.x));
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
      zs.push(object.quaternion.z);
      ws.push(object.quaternion.w);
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
    expect(moved.position.toArray()).toEqual([1, 2, 3]);
    expect(withTransform2d.position.toArray()).toEqual([9, 9, 9]);
    expect(bare.position.toArray()).toEqual([8, 8, 8]);
  });

  it("a transform3d object attached after the first frame is posed on its next render at physicsHz 0", async () => {
    const object = new Object3D();
    const xs: number[] = [];
    const session = await openScene(() => xs.push(object.position.x), 0);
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
    expect(object.position.toArray()).toEqual([1, 2, 3]);
    mover.three.detach();
    mover.transform.setPosition(4, 5, 6);
    mover.three.attach(object);
    await session.handle.advance(2, FRAME);
    expect(object.position.toArray()).toEqual([4, 5, 6]);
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
    expect(flat.position.toArray()).toEqual([5, 6, 0]);
    expect(solid.position.toArray()).toEqual([1, 2, 3]);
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
    expect(first.position.toArray()).toEqual([1, 1, 1]);
    expect(second.position.toArray()).toEqual([2, 2, 2]);
  });
});

describe("useThree attach and detach", () => {
  it("attaching an object adds it to the scene and exposes it as the handle object", async () => {
    const object = new Object3D();
    const session = await openScene();
    const { mover } = spawnMover(session, { options: { pose: "transform2d" }, object });
    expect(mover.three.object).toBe(object);
    expect(session.handle.engine.inject("renderer:three").scene.children).toContain(object);
  });

  it("attach replaces the previous object of the handle", async () => {
    const first = new Object3D();
    const second = new Object3D();
    const session = await openScene();
    const { mover } = spawnMover(session, { options: { pose: "transform2d" }, object: first });
    mover.three.attach(second);
    const { children } = session.handle.engine.inject("renderer:three").scene;
    expect(children).not.toContain(first);
    expect(children).toContain(second);
    expect(mover.three.object).toBe(second);
  });

  it("attaching the same object twice to one handle keeps it attached once", async () => {
    const object = new Object3D();
    const session = await openScene();
    const { mover } = spawnMover(session, { options: { pose: "transform2d" }, object });
    mover.three.attach(object);
    expect(mover.three.object).toBe(object);
    const { children } = session.handle.engine.inject("renderer:three").scene;
    expect(children.filter((child) => child === object)).toHaveLength(1);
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
    expect(session.handle.engine.inject("renderer:three").scene.children).toContain(object);
    mover.three.detach();
    expect(mover.three.object).toBeNull();
    expect(session.handle.engine.inject("renderer:three").scene.children).not.toContain(object);
    expect(disposed).toEqual({ geometry: 0, material: 0, texture: 0 });
  });

  it("destroying the actor removes the object without disposing it", async () => {
    const geometry = new BoxGeometry();
    const material = new MeshBasicMaterial();
    const object = new Mesh(geometry, material);
    const disposed = { object: 0, geometry: 0, material: 0 };
    object.addEventListener("dispose", () => (disposed.object += 1));
    geometry.addEventListener("dispose", () => (disposed.geometry += 1));
    material.addEventListener("dispose", () => (disposed.material += 1));
    const session = await openScene();
    const spawned = spawnMover(session, { options: { pose: "transform2d" }, object });
    expect(session.handle.engine.inject("renderer:three").scene.children).toContain(object);
    session.handle.engine.run(() => spawned.despawn());
    expect(session.handle.engine.inject("renderer:three").scene.children).not.toContain(object);
    expect(object.parent).toBeNull();
    expect(disposed).toEqual({ object: 0, geometry: 0, material: 0 });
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
