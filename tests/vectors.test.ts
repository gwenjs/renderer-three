// @vitest-environment happy-dom
/** The texture of an SVG is one for each engine, and its memory comes back (#81). Its pixels: `tests/e2e`. */
import { defineActor, definePrefab, useActor } from "#gwen/actor";
import { defineScene, onEnter } from "#gwen/scene";
import type { Camera, Scene } from "three";
import { Mesh, ShaderMaterial, Texture } from "three";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { preloadImage, useImage } from "../src/visual.js";
import { closeSessions, navigate, openSession, startOn } from "./support/host.js";

const IMAGE = { kind: "image", key: "ship", url: "/ship.svg" } as const;

// happy-dom loads no file: each one is there at once, 40 by 20.
beforeEach(() => {
  vi.spyOn(HTMLImageElement.prototype, "decode").mockResolvedValue();
  vi.spyOn(HTMLImageElement.prototype, "naturalWidth", "get").mockReturnValue(40);
  vi.spyOn(HTMLImageElement.prototype, "naturalHeight", "get").mockReturnValue(20);
});
afterEach(async () => {
  await closeSessions();
  vi.restoreAllMocks();
});

/** What `WebGLRenderer.render` does before it draws: the scene, then each `LOD`. */
function render(scene: Scene, camera: Camera): void {
  scene.updateMatrixWorld();
  scene.traverse((object) => {
    if ("isLOD" in object && "update" in object && typeof object.update === "function")
      object.update(camera);
  });
}

/** The textures that the looks of `scene` read. */
function texturesOf(scene: Scene): Texture[] {
  const found = new Set<Texture>();
  scene.traverse((object) => {
    for (const material of object instanceof Mesh ? [object.material].flat() : []) {
      const map: unknown = material instanceof ShaderMaterial && material.uniforms["map"]?.value;
      if (map instanceof Texture) found.add(map);
    }
  });
  return [...found];
}

/** The width of each level of a texture, as the card gets it. None: the file as it is. */
const levels = ({ mipmaps }: Texture): (number | undefined)[] =>
  (mipmaps ?? []).map((level) => ("naturalWidth" in level ? 40 : level.width));

it("two engines have each their own texture of an SVG, and a scene that is left gives back what it took", async () => {
  const open = async (w: number) => {
    const session = await openSession(true, 60, true);
    const { engine } = session.handle;
    await engine.use(
      session.plugin({ createRenderer: () => ({ ...session.stub.renderer, render }) }),
    );
    const Ship = defineActor(
      "VectorShip",
      definePrefab([]),
      () => void useImage({ image: IMAGE, w }),
    );
    await engine.use(Ship.plugin);
    await engine.run(() => preloadImage(IMAGE));
    const sky = defineScene("sky", () => {
      const ships = useActor(Ship);
      onEnter(() => void ships.spawn());
    });
    await startOn(
      session,
      sky,
      defineScene("cave", () => {}),
    );
    await session.handle.advance(2, 1 / 60);
    const { scene } = engine.inject("renderer:three");
    const [texture] = texturesOf(scene);
    if (texture === undefined) throw new Error("no texture");
    return { session, scene, texture };
  };
  // The screen has two pixels for one unit.
  const [large, small] = [await open(160), await open(20)];
  expect(levels(large.texture)).toEqual([320, 160, 80, 40]);
  expect(levels(small.texture)).toEqual([]);
  const freed = vi.fn();
  large.texture.addEventListener("dispose", freed);
  await navigate(large.session, (scenes) => scenes.replace("cave"));
  expect(texturesOf(large.scene)).toEqual([]);
  // Two seconds: a look that comes back before finds the texture.
  expect(levels(large.texture)).toEqual([320, 160, 80, 40]);
  await vi.waitFor(() => expect(levels(large.texture)).toEqual([]), 4000);
  expect(freed).toHaveBeenCalledTimes(1);
  expect(texturesOf(small.scene)).toEqual([small.texture]);
});
