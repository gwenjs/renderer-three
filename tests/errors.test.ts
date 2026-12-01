// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { GwenRendererThreeError } from "../src/errors.js";
import { ThreeRendererPlugin } from "../src/plugin.js";
import { closeSessions, openSession } from "./support/host.js";

afterEach(closeSessions);

const FRAME = 1 / 60;

describe("errors", () => {
  it("without WebGL2 the host reports RENDERER_THREE:WEBGL_UNAVAILABLE with the three.js error as cause and no canvas remains", async () => {
    expect(document.createElement("canvas").getContext("webgl2")).toBeNull();
    const session = await openSession();
    const { engine } = session.handle;
    const events: Parameters<Parameters<typeof engine.errors.on>[0]>[0][] = [];
    engine.errors.on((event) => events.push(event));
    await engine.use(ThreeRendererPlugin());
    await session.handle.advance(1, FRAME);
    expect(events.map((event) => event.code)).toEqual(["RENDERER_THREE:WEBGL_UNAVAILABLE"]);
    const failure = events[0]?.error;
    expect(failure).toBeInstanceOf(GwenRendererThreeError);
    expect(failure instanceof Error ? failure.cause : undefined).toMatchObject({
      message: expect.stringContaining("Error creating WebGL context"),
    });
    expect(session.container.querySelectorAll("canvas")).toHaveLength(0);
    expect(engine.inject("layerManager").has("renderer:three")).toBe(false);
  });

  it("the WEBGL_UNAVAILABLE error docsUrl points at the renderer-three Pages base and the code anchor", async () => {
    const session = await openSession();
    const { engine } = session.handle;
    const events: Parameters<Parameters<typeof engine.errors.on>[0]>[0][] = [];
    engine.errors.on((event) => events.push(event));
    await engine.use(ThreeRendererPlugin());
    await session.handle.advance(1, FRAME);
    const failure = events[0]?.error;
    expect(failure instanceof GwenRendererThreeError ? failure.docsUrl : undefined).toBe(
      "https://gwenjs.github.io/renderer-three/api/errors#renderer-three-webgl-unavailable",
    );
  });

  it("getLayerElement before mount throws RENDERER_THREE:NOT_MOUNTED", async () => {
    const session = await openSession();
    await session.handle.engine.use(session.plugin());
    const service = session.handle.engine.inject("renderer:three");
    expect(() => service.getLayerElement("world")).toThrowError(
      expect.objectContaining({ code: "RENDERER_THREE:NOT_MOUNTED" }),
    );
    expect(() => service.getLayerElement("world")).toThrowError(GwenRendererThreeError);
    expect(() => service.getLayerElement("world")).toThrowError(
      /does not exist before the renderer is mounted/,
    );
  });

  it("getLayerElement of an unknown layer throws RENDERER:UNKNOWN_LAYER", async () => {
    const session = await openSession();
    await session.handle.engine.use(session.plugin());
    const service = session.handle.engine.inject("renderer:three");
    expect(() => service.getLayerElement("nope")).toThrowError(
      expect.objectContaining({ code: "RENDERER:UNKNOWN_LAYER" }),
    );
    await session.handle.advance(1, FRAME);
    expect(() => service.getLayerElement("nope")).toThrowError(
      expect.objectContaining({ code: "RENDERER:UNKNOWN_LAYER" }),
    );
    expect(() => service.getLayerElement("toString")).toThrowError(
      expect.objectContaining({ code: "RENDERER:UNKNOWN_LAYER" }),
    );
  });
});
