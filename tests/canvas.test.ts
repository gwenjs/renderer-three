// @vitest-environment happy-dom
import { RenderHostPlugin } from "@gwenjs/renderer-core";
import { RENDERER_CONTRACT_VERSION } from "@gwenjs/schema";
import type { RenderView, RendererService } from "@gwenjs/schema";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MAIN_CAMERA, closeSessions, openSession } from "./support/host.js";

afterEach(async () => {
  await closeSessions();
  vi.unstubAllGlobals();
});

/** A layers renderer like renderer-html: one DOM layer above the canvas. */
function overlay(): RendererService {
  const element = document.createElement("div");
  return {
    name: "renderer:overlay",
    contractVersion: RENDERER_CONTRACT_VERSION,
    layers: { hud: { order: 10 } },
    mount() {},
    unmount() {},
    resize() {},
    getLayerElement: () => element,
  };
}

const WORLD_CANVAS = 'canvas[data-gwen-layer="renderer:three:world"]';

describe("canvas", () => {
  it("after start the host root holds one canvas tagged renderer:three:world", async () => {
    const session = await openSession();
    await session.handle.engine.use(session.plugin());
    await session.handle.advance(1, 1 / 60);
    expect(session.container.querySelectorAll(WORLD_CANVAS)).toHaveLength(1);
    expect(session.container.querySelectorAll("canvas")).toHaveLength(1);
  });

  it("with a second layers renderer installed there is still one canvas", async () => {
    const session = await openSession();
    const { engine } = session.handle;
    await engine.use(session.plugin());
    engine.inject("layerManager").register(overlay());
    await session.handle.advance(1, 1 / 60);
    expect(session.container.querySelectorAll(WORLD_CANVAS)).toHaveLength(1);
    expect(
      session.container.querySelectorAll('[data-gwen-layer="renderer:overlay:hud"]'),
    ).toHaveLength(1);
  });

  it("engine.use after start mounts the canvas at once", async () => {
    const session = await openSession();
    await session.handle.advance(1, 1 / 60);
    expect(session.container.querySelectorAll("canvas")).toHaveLength(0);
    await session.handle.engine.use(session.plugin());
    expect(session.container.querySelectorAll(WORLD_CANVAS)).toHaveLength(1);
  });

  it("mount configures the renderer: pixel ratio 1, scissor test on and the clear color option", async () => {
    const session = await openSession();
    await session.handle.engine.use(session.plugin({ clearColor: 0x336699 }));
    await session.handle.advance(1, 1 / 60);
    expect(session.stub.named("setPixelRatio").map((call) => call.args)).toEqual([[1]]);
    expect(session.stub.named("setScissorTest").map((call) => call.args)).toEqual([[true]]);
    expect(session.stub.named("setClearColor").map((call) => call.args)).toEqual([[0x336699]]);
  });

  it("resize before mount is stored and applied when the canvas is created", async () => {
    const session = await openSession();
    await session.handle.engine.use(session.plugin());
    const service = session.handle.engine.inject("renderer:three");
    service.resize(120, 80, 2);
    service.mount(session.container);
    const canvas = session.container.querySelector("canvas");
    expect(canvas).not.toBeNull();
    expect([canvas?.width, canvas?.height]).toEqual([240, 160]);
    service.mount(session.container);
    expect(session.container.querySelectorAll("canvas")).toHaveLength(1);
  });

  it("resize sets the backing store to css times dpr", async () => {
    const session = await openSession();
    await session.handle.engine.use(session.plugin());
    await session.handle.advance(1, 1 / 60);
    const canvas = session.container.querySelector("canvas");
    expect(canvas).not.toBeNull();
    expect([canvas?.width, canvas?.height]).toEqual([1600, 1200]);
    session.sizes.emit(400, 300, 1.5);
    expect([canvas?.width, canvas?.height]).toEqual([600, 450]);
    expect(session.stub.named("setSize").at(-1)?.args).toEqual([600, 450, false]);
    session.sizes.emit(333, 201, 1.5);
    expect([canvas?.width, canvas?.height]).toEqual([500, 302]);
  });
});

describe("the pixels that the browser counts", () => {
  /** The observers at work: happy-dom counts no pixel, the test does it. */
  const counting = new Map<object, (width: number, height: number) => void>();
  let asked = 0;
  const count = (width: number, height: number): void =>
    counting.forEach((tell) => tell(width, height));

  /** A game with one camera on the whole screen, at a density of 1.25. */
  async function open(width: number, height: number) {
    observe();
    const session = await openSession();
    const { engine } = session.handle;
    await engine.use(session.plugin());
    engine.inject("cameraManager").set("main", MAIN_CAMERA);
    const frame = () => session.handle.advance(1, 1 / 60);
    await frame();
    session.sizes.emit(width, height, 1.25);
    await frame();
    const own = (): number[] => {
      const canvas = session.container.querySelector("canvas");
      return [canvas?.width ?? 0, canvas?.height ?? 0];
    };
    const viewport = () => session.stub.named("setViewport").at(-1)?.args;
    return { session, engine, frame, own, viewport };
  }

  /** Puts an observer that the test drives in the page. */
  function observe(): void {
    counting.clear();
    asked = 0;
    class Observer {
      constructor(private readonly tell: (entries: readonly object[]) => void) {}
      observe(): void {
        asked += 1;
        counting.set(this, (inlineSize, blockSize) =>
          this.tell([{ devicePixelContentBoxSize: [{ inlineSize, blockSize }] }]),
        );
      }
      unobserve(): void {
        counting.delete(this);
      }
      disconnect(): void {
        counting.delete(this);
      }
    }
    vi.stubGlobal("ResizeObserver", Observer);
    vi.stubGlobal("ResizeObserverEntry", { prototype: { devicePixelContentBoxSize: [] } });
  }

  it("are given to the canvas just before the next drawing, and the view ends with the canvas", async () => {
    // 482.5 by 376.25.
    const { session, frame, own, viewport } = await open(386, 301);
    expect(own()).toEqual([483, 376]);
    count(482, 377);
    expect(own()).toEqual([483, 376]);
    await frame();
    expect(own()).toEqual([482, 377]);
    expect(viewport()).toEqual([0, 0, 482, 377]);
    // Asked once for each size of the game, not for each picture.
    const before = asked;
    await frame();
    await frame();
    expect(asked).toBe(before);
    // The same count again: the GPU does not make its buffers again.
    const made = session.stub.named("setSize").length;
    count(482, 377);
    await frame();
    expect(session.stub.named("setSize")).toHaveLength(made);
  });

  it("move the end of the last view only, with two views of whole pixels side by side", async () => {
    const { session, engine, frame } = await open(386, 301);
    count(482, 377);
    await frame();
    const flat = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
    const viewOf = (x: number, width: number): RenderView => ({
      viewportId: "main",
      eye: "none",
      viewMatrix: flat,
      projectionMatrix: flat,
      pixelRect: { x, y: 0, width, height: 376 },
    });
    engine.inject("renderer:three").renderViews([viewOf(0, 242), viewOf(242, 241)], 1);
    const rects = [
      [0, 0, 242, 377],
      [242, 0, 240, 377],
    ];
    expect(
      session.stub
        .named("setScissor")
        .slice(-2)
        .map(({ args }) => args),
    ).toEqual(rects);
  });

  it("are taken two pixels away from the size of gwen, and refused three pixels away", async () => {
    const { frame, own } = await open(386, 301);
    count(481, 374);
    await frame();
    expect(own()).toEqual([481, 374]);
    // The page stretches the game on one side: the canvas has the pixels of gwen again.
    count(486, 376);
    await frame();
    expect(own()).toEqual([483, 376]);
  });

  it("change nothing while the page hides the canvas", async () => {
    const { frame, own } = await open(386, 301);
    count(482, 377);
    await frame();
    count(0, 0);
    await frame();
    expect(own()).toEqual([482, 377]);
  });

  it("change nothing before gwen gives a size", async () => {
    observe();
    const session = await openSession(false);
    const { engine } = session.handle;
    await engine.use(RenderHostPlugin({ container: session.container }));
    await engine.use(session.plugin());
    await session.handle.advance(1, 1 / 60);
    const service = engine.inject("renderer:three");
    service.renderViews([], 1);
    // The first picture after a size of gwen asks the browser to count.
    expect(counting.size).toBe(0);
    const canvas = session.container.querySelector("canvas");
    // The size of a canvas that nobody has written.
    expect([canvas?.width, canvas?.height]).toEqual([300, 150]);
  });

  it("are forgotten when gwen gives another size before the next drawing", async () => {
    const { session, frame, own } = await open(386, 301);
    count(482, 376);
    // 482.5 by 377.5.
    session.sizes.emit(386, 302, 1.25);
    await frame();
    expect(own()).toEqual([483, 378]);
  });

  it.each(["stop", "unuse"] as const)("are not counted any more after `%s`", async (end) => {
    const { session, engine, frame, own } = await open(386, 301);
    expect(counting.size).toBe(1);
    count(482, 377);
    if (end === "stop") await engine.stop();
    else await engine.unuse("@gwenjs/renderer-three");
    expect(counting.size).toBe(0);
    if (end === "stop") return;
    // A count of the canvas that is gone is not for the next one.
    await engine.use(session.plugin());
    await frame();
    expect(own()).toEqual([483, 376]);
    expect(counting.size).toBe(1);
  });
});
