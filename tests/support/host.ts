import { useScenes } from "#gwen/scene";
import type { SceneFactory } from "#gwen/scene";
import { createRealEngine, startScenes } from "@gwenjs/core/testing";
import type { RealEngineHandle, SceneManifestRegistry } from "@gwenjs/core/testing";
import { RenderHostPlugin, ScreenPlugin } from "@gwenjs/renderer-core";
import { MockSizeProvider } from "@gwenjs/renderer-core/testing";
import type { MockSizeProviderHandle } from "@gwenjs/renderer-core/testing";
import type { CameraState, GwenLogEntry, GwenPlugin, IGwenLogProvider } from "@gwenjs/schema";
import type { Camera, Scene } from "three";
import { expect } from "vitest";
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

export const MAIN_CAMERA: CameraState = {
  worldTransform: { position: { x: 0, y: 0, z: 5 }, rotation: { x: 0, y: 0, z: 0 } },
  projection: { type: "perspective", fov: Math.PI / 3, near: 0.1, far: 100 },
  viewportId: "main",
  active: true,
  priority: 0,
};

export interface Session {
  readonly handle: RealEngineHandle;
  readonly container: HTMLElement;
  readonly sizes: MockSizeProviderHandle;
  readonly stub: Stub;
  readonly warnings: string[];
  /** The plugin with the stub GPU seam. */
  plugin(options?: ThreeRendererOptions): GwenPlugin;
}

const open: Session[] = [];

/**
 * One real engine on a real render host and screen plugin, the stub as the only fake.
 * `scenes` installs the scene runtime, so a test enters scenes with `startScenes`.
 */
export async function openSession(host = true, physicsHz = 60, scenes = false): Promise<Session> {
  const warnings: string[] = [];
  const provider: IGwenLogProvider = {
    handle(entry: GwenLogEntry) {
      if (entry.level === "warn") warnings.push(entry.message);
    },
  };
  const handle = await createRealEngine({
    variant: "light",
    maxEntities: 64,
    physicsHz,
    logger: { providers: [provider], minLevel: "warn" },
    ...(scenes ? ({ scenes: true } as const) : {}),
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
    warnings,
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

/** Register `scenes`, start the scene runtime on the first one, then run one frame. */
export async function startOn(session: Session, ...scenes: SceneFactory[]): Promise<void> {
  const register = (registry: SceneManifestRegistry): void => {
    for (const scene of scenes) registry.register(scene);
  };
  await startScenes(session.handle.engine, register, scenes[0]?.sceneName);
  await session.handle.advance(1, 1 / 60);
}

/** Run one navigation, check it went through, then run one frame. */
export async function navigate(
  session: Session,
  move: (scenes: ReturnType<typeof useScenes>) => Promise<{ ok: boolean }>,
): Promise<void> {
  const result = await move(session.handle.engine.run(() => useScenes()));
  expect(result.ok).toBe(true);
  await session.handle.advance(1, 1 / 60);
}
