// @vitest-environment happy-dom
import { RENDERER_CONTRACT_VERSION } from "@gwenjs/schema";
import type { RendererService } from "@gwenjs/schema";
import { afterEach, describe, expect, it } from "vitest";
import { closeSessions, openSession } from "./support/host.js";

afterEach(closeSessions);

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
