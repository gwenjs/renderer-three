// @vitest-environment happy-dom
import { GwenContextError } from "@gwenjs/kit";
import { afterEach, describe, expect, it } from "vitest";
import { GwenRendererThreeError, RendererThreeErrorCodes } from "../src/errors.js";
import type { RendererThreeErrorCode } from "../src/errors.js";
import { ThreeRendererPlugin } from "../src/plugin.js";
import { useThree } from "../src/use-three.js";
import { installMover, spawnMover } from "./support/actors.js";
import { closeSessions, openSession } from "./support/host.js";
import { readText } from "./support/repo.js";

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

  it("useThree outside an actor throws CORE:OUTSIDE_ACTOR_CONTEXT naming useThree", async () => {
    const session = await openSession();
    const { engine } = session.handle;
    await engine.use(session.plugin());
    let caught: unknown;
    try {
      engine.run(() => useThree());
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(GwenContextError);
    expect(caught).toMatchObject({ code: "CORE:OUTSIDE_ACTOR_CONTEXT", composable: "useThree" });
    expect(caught instanceof GwenContextError ? caught.hint : "not a context error").toBe(
      __GWEN_DEV__
        ? "Call useThree() synchronously inside defineActor(…, () => { … })."
        : undefined,
    );
    expect(caught instanceof Error ? caught.cause : undefined).toMatchObject({
      code: "CORE:OUTSIDE_ACTOR_CONTEXT",
    });
  });

  it("useThree outside any engine throws CORE:OUTSIDE_ACTOR_CONTEXT naming useThree", () => {
    expect(() => useThree()).toThrowError(
      expect.objectContaining({ code: "CORE:OUTSIDE_ACTOR_CONTEXT", composable: "useThree" }),
    );
  });

  it("useThree without the renderer installed throws CORE:PLUGIN_NOT_FOUND naming renderer:three", async () => {
    const session = await openSession();
    await installMover(session);
    let caught: unknown;
    try {
      spawnMover(session);
    } catch (error) {
      caught = error;
    }
    expect(caught).toMatchObject({ code: "CORE:PLUGIN_NOT_FOUND" });
    expect(caught instanceof Error ? caught.message : "").toContain(
      'No plugin provides service "renderer:three".',
    );
  });

  it("every RendererThreeErrorCodes value has an anchor in docs/api/errors.md and docsUrl points at it", () => {
    const text = readText("docs/api/errors.md");
    const anchors: Record<RendererThreeErrorCode, string> = {
      "RENDERER_THREE:WEBGL_UNAVAILABLE": "renderer-three-webgl-unavailable",
      "RENDERER_THREE:NOT_MOUNTED": "renderer-three-not-mounted",
      "RENDERER_THREE:OBJECT_ALREADY_ATTACHED": "renderer-three-object-already-attached",
    };
    const codes = Object.values(RendererThreeErrorCodes);
    expect(codes).toHaveLength(3);
    for (const code of codes) {
      const fragment = anchors[code];
      expect(new GwenRendererThreeError(code, "probe").docsUrl, code).toBe(
        `https://gwenjs.github.io/renderer-three/api/errors#${fragment}`,
      );
      expect(text, code).toContain(`### ${code} {#${fragment}}`);
    }
  });
});
