// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { closeSessions, openSession } from "./support/host.js";

afterEach(closeSessions);

const FRAME = 1 / 60;

describe("teardown", () => {
  it("unuse then use again mounts a new canvas", async () => {
    const session = await openSession();
    const { engine } = session.handle;
    await engine.use(session.plugin());
    await session.handle.advance(1, FRAME);
    const first = session.container.querySelector("canvas");
    expect(first).not.toBeNull();
    await engine.unuse("@gwenjs/renderer-three");
    expect(session.stub.named("dispose")).toHaveLength(1);
    expect(session.stub.named("forceContextLoss")).toHaveLength(1);
    expect(first?.isConnected).toBe(false);
    expect(engine.inject("layerManager").has("renderer:three")).toBe(false);
    await engine.use(session.plugin());
    const second = session.container.querySelector("canvas");
    expect(second).not.toBe(first);
    expect(second?.isConnected).toBe(true);
  });
});
