// @vitest-environment happy-dom
import { Matrix4, Object3D } from "three";
import { afterEach, describe, expect, it } from "vitest";
import { closeSessions, MAIN_CAMERA, openSession } from "./support/host.js";

afterEach(closeSessions);

const FRAME = 1 / 60;

describe("renderViews", () => {
  it("one camera renders once per engine:render with the view matrix as the camera inverse", async () => {
    const session = await openSession();
    const { engine } = session.handle;
    await engine.use(session.plugin());
    engine.inject("cameraManager").set("main", MAIN_CAMERA);
    await session.handle.advance(3, FRAME);
    const renders = session.stub.named("render");
    expect(renders).toHaveLength(3);
    const camera = renders[0]?.args[1];
    expect(camera).toHaveProperty("matrixWorldInverse");
    const inverse: Matrix4 = Reflect.get(Object(camera), "matrixWorldInverse");
    const world: Matrix4 = Reflect.get(Object(camera), "matrixWorld");
    const product = new Matrix4().multiplyMatrices(world, inverse).elements;
    new Matrix4().identity().elements.forEach((value, index) => {
      expect(product[index]).toBeCloseTo(value, 5);
    });
    const written = new Float32Array(16);
    inverse.toArray(written);
    expect(written[14]).toBeCloseTo(-5, 5);
    const projection: Matrix4 = Reflect.get(Object(camera), "projectionMatrix");
    const projectionInverse: Matrix4 = Reflect.get(Object(camera), "projectionMatrixInverse");
    const projectionProduct = new Matrix4().multiplyMatrices(
      projection,
      projectionInverse,
    ).elements;
    new Matrix4().identity().elements.forEach((value, index) => {
      expect(projectionProduct[index]).toBeCloseTo(value, 5);
    });
    // MAIN_CAMERA on the 800 by 600 screen: the host writes this perspective.
    const spec = MAIN_CAMERA.projection;
    if (spec.type !== "perspective") {
      expect(spec.type).toBe("perspective");
      return;
    }
    const top = spec.near * Math.tan(spec.fov / 2);
    const height = top + top;
    const width = height * (800 / 600);
    const expected = new Matrix4().makePerspective(
      -width / 2,
      width / 2,
      top,
      -top,
      spec.near,
      spec.far,
    );
    const writtenProjection = new Float32Array(16);
    projection.toArray(writtenProjection);
    expected.elements.forEach((value, index) => {
      expect(writtenProjection[index]).toBeCloseTo(value, 5);
    });
  });

  it("two viewports render twice with their own bottom-left viewport and scissor", async () => {
    const session = await openSession();
    const { engine } = session.handle;
    await engine.use(session.plugin());
    const viewports = engine.inject("viewportManager");
    viewports.remove("main");
    // Top-left and bottom-right quarters: the canvas is 1600 x 1200 device pixels.
    viewports.set("a", { x: 0, y: 0, width: 0.5, height: 0.5 });
    viewports.set("b", { x: 0.5, y: 0.5, width: 0.5, height: 0.5 });
    engine.inject("cameraManager").set("a", { ...MAIN_CAMERA, viewportId: "a" });
    engine.inject("cameraManager").set("b", { ...MAIN_CAMERA, viewportId: "b" });
    await session.handle.advance(1, FRAME);
    expect(session.stub.named("render")).toHaveLength(2);
    // WebGL origin is bottom-left: the top-left quarter has y = 600.
    const rects = [
      [0, 600, 800, 600],
      [800, 0, 800, 600],
    ];
    expect(session.stub.named("setViewport").map((call) => call.args)).toEqual(rects);
    expect(session.stub.named("setScissor").map((call) => call.args)).toEqual(rects);
  });

  it("zero views clears the canvas and does not render", async () => {
    const session = await openSession();
    await session.handle.engine.use(session.plugin());
    await session.handle.advance(1, FRAME);
    expect(session.stub.named("render")).toHaveLength(0);
    expect(session.stub.named("clear")).toHaveLength(1);
    // The scissor of the last view would clip the clear: it covers the whole canvas first.
    expect(session.stub.calls.slice(-2)).toEqual([
      { name: "setScissor", args: [0, 0, 1600, 1200] },
      { name: "clear", args: [] },
    ]);
  });

  it.skipIf(!__GWEN_DEV__)(
    "zero views with an object in the scene logs one warning per mount",
    async () => {
      const session = await openSession();
      const { engine } = session.handle;
      await engine.use(session.plugin());
      engine.inject("renderer:three").scene.add(new Object3D());
      await session.handle.advance(3, FRAME);
      expect(session.warnings).toHaveLength(1);
      expect(session.warnings[0]).toContain("no active camera view");
    },
  );

  it.skipIf(__GWEN_DEV__)("a production build logs no warning for zero views", async () => {
    const session = await openSession();
    const { engine } = session.handle;
    await engine.use(session.plugin());
    engine.inject("renderer:three").scene.add(new Object3D());
    await session.handle.advance(3, FRAME);
    expect(session.warnings).toEqual([]);
  });

  it("zero views with an empty scene logs no warning", async () => {
    const session = await openSession();
    await session.handle.engine.use(session.plugin());
    await session.handle.advance(3, FRAME);
    expect(session.warnings).toEqual([]);
  });

  it("the camera objects are reused from one frame to the next", async () => {
    const session = await openSession();
    const { engine } = session.handle;
    await engine.use(session.plugin());
    engine.inject("cameraManager").set("main", MAIN_CAMERA);
    await session.handle.advance(2, FRAME);
    const [first, second] = session.stub.named("render");
    expect(first?.args[1]).toBeDefined();
    expect(second?.args[1]).toBe(first?.args[1]);
  });

  it("renderViews before mount and after stop draws nothing", async () => {
    const session = await openSession();
    const { engine } = session.handle;
    await engine.use(session.plugin());
    const service = engine.inject("renderer:three");
    service.renderViews([], 1);
    expect(session.stub.calls).toEqual([]);
    await session.handle.advance(1, FRAME);
    await session.handle.dispose();
    const before = session.stub.calls.length;
    service.renderViews([], 1);
    expect(session.stub.calls).toHaveLength(before);
  });
});
