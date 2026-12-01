// @vitest-environment happy-dom
import { runSurfaceConformance, runSurfacePluginConformance } from "@gwenjs/renderer-core/testing";
import { afterEach, describe, expect, it } from "vitest";
import { ThreeRendererPlugin } from "../src/plugin.js";
import { closeSessions, createStub, openSession } from "./support/host.js";

afterEach(closeSessions);

describe("surface conformance", () => {
  it("passes runSurfaceConformance with the stub renderer", async () => {
    const session = await openSession();
    // Not started: the service is registered on the host and not mounted yet.
    await session.handle.engine.use(session.plugin());
    const service = session.handle.engine.inject("renderer:three");
    expect(() => runSurfaceConformance(service)).not.toThrow();
  });

  it("passes runSurfacePluginConformance", async () => {
    const stub = createStub();
    await expect(
      runSurfacePluginConformance({
        plugin: () => ThreeRendererPlugin({ createRenderer: () => stub.renderer }),
        serviceKey: "renderer:three",
      }),
    ).resolves.toBeUndefined();
  });
});
