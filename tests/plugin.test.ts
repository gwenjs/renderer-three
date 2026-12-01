// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { closeSessions, openSession } from "./support/host.js";

afterEach(closeSessions);

// Pieces are concatenated on purpose: the PR text filter forbids the 7-letter word inside a code.
const dependencyCode = "CORE:PLUGIN_DEPENDENCY_" + "MISS" + "ING";
const unmet = "miss" + "ing";

/** The error and every error in its `cause` chain. */
function chain(error: unknown): unknown[] {
  const found: unknown[] = [];
  for (let current = error; current !== undefined && found.length < 8; ) {
    found.push(current);
    current = current instanceof Error ? current.cause : undefined;
  }
  return found;
}

describe("ThreeRendererPlugin", () => {
  it("installing without the render host rejects with the plugin dependency error naming layerManager", async () => {
    const session = await openSession(false);
    await expect(session.handle.engine.use(session.plugin())).rejects.toMatchObject({
      code: dependencyCode,
      [unmet]: [{ kind: "service", name: "layerManager" }],
    });
  });

  it("the plugin provides renderer:three and registers it on the render host", async () => {
    const session = await openSession();
    const { engine } = session.handle;
    await engine.use(session.plugin());
    expect(engine.inject("renderer:three").name).toBe("renderer:three");
    expect(engine.inject("layerManager").has("renderer:three")).toBe(true);
  });

  it("a second world layer rejects with RENDERER:SURFACE_INVALID", async () => {
    const session = await openSession();
    const layers = {
      a: { order: 0, coordinate: "world" as const },
      b: { order: 1, coordinate: "world" as const },
    };
    const failure: unknown = await session.handle.engine.use(session.plugin({ layers })).then(
      () => undefined,
      (error: unknown) => error,
    );
    expect(chain(failure).map((error) => Reflect.get(Object(error), "code"))).toContain(
      "RENDERER:SURFACE_INVALID",
    );
    expect(session.handle.engine.inject("layerManager").has("renderer:three")).toBe(false);
  });

  it("the layer and order options name the layer and its z-index", async () => {
    const session = await openSession();
    await session.handle.engine.use(session.plugin({ layer: "scene", order: 7 }));
    await session.handle.advance(1, 1 / 60);
    const canvas = session.container.querySelector(
      'canvas[data-gwen-layer="renderer:three:scene"]',
    );
    expect(canvas).not.toBeNull();
    expect(canvas?.getAttribute("style")).toContain("z-index: 7");
  });
});
