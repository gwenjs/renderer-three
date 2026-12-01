import { createRealEngine } from "@gwenjs/core/testing";
import type { RealEngineHandle } from "@gwenjs/core/testing";
import { RenderHostPlugin, ScreenPlugin } from "@gwenjs/renderer-core";
import { MockSizeProvider } from "@gwenjs/renderer-core/testing";
import type { MockSizeProviderHandle } from "@gwenjs/renderer-core/testing";
import type { GwenPlugin } from "@gwenjs/schema";
import type { Camera, Scene } from "three";
import { ThreeRendererPlugin } from "../../src/plugin.js";
import type { RendererLike, ThreeRendererOptions } from "../../src/types.js";

/** One recorded call of the stub GPU renderer. */
export interface Call {
  readonly name: string;
  readonly args: readonly unknown[];
}

/** A stub `WebGLRenderer` seam that records every call, in order. */
export interface Stub {
  readonly renderer: RendererLike;
  readonly calls: Call[];
  named(name: string): Call[];
}

export function createStub(): Stub {
  const calls: Call[] = [];
  const record =
    (name: string) =>
    (...args: unknown[]): void => {
      calls.push({ name, args });
    };
  const renderer: RendererLike = {
    setPixelRatio: record("setPixelRatio"),
    setSize: record("setSize"),
    setViewport: record("setViewport"),
    setScissor: record("setScissor"),
    setScissorTest: record("setScissorTest"),
    setClearColor: record("setClearColor"),
    clear: record("clear"),
    render: (scene: Scene, camera: Camera): void => {
      calls.push({ name: "render", args: [scene, camera] });
    },
    dispose: record("dispose"),
    forceContextLoss: record("forceContextLoss"),
  };
  return { renderer, calls, named: (name) => calls.filter((call) => call.name === name) };
}

export interface Session {
  readonly handle: RealEngineHandle;
  readonly container: HTMLElement;
  readonly sizes: MockSizeProviderHandle;
  readonly stub: Stub;
  /** The plugin with the stub GPU seam. */
  plugin(options?: ThreeRendererOptions): GwenPlugin;
}

const open: Session[] = [];

/** One real engine on a real render host and screen plugin, the stub as the only fake. */
export async function openSession(host = true): Promise<Session> {
  const handle = await createRealEngine({
    variant: "light",
    maxEntities: 64,
    physicsHz: 60,
  });
  const container = document.createElement("div");
  document.body.appendChild(container);
  const sizes = MockSizeProvider({ width: 800, height: 600, dpr: 2 });
  const stub = createStub();
  const session: Session = {
    handle,
    container,
    sizes,
    stub,
    plugin: (options = {}) =>
      ThreeRendererPlugin({ createRenderer: () => stub.renderer, ...options }),
  };
  open.push(session);
  if (host) {
    await handle.engine.use(RenderHostPlugin({ container }));
    await handle.engine.use(ScreenPlugin({ sizeProvider: sizes }));
  }
  return session;
}

/** Dispose every engine and remove every container the test opened. */
export async function closeSessions(): Promise<void> {
  const sessions = open.splice(0).reverse();
  let first: unknown;
  for (const session of sessions) {
    try {
      await session.handle.dispose();
    } catch (error) {
      first ??= error;
    }
    try {
      session.container.remove();
    } catch (error) {
      first ??= error;
    }
  }
  if (first !== undefined) throw first;
}
