// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { GwenRendererThreeError } from "../src/errors.js";
import { closeSessions, openSession } from "./support/host.js";

afterEach(closeSessions);

const FRAME = 1 / 60;

describe("errors", () => {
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
