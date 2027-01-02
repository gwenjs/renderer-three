// @vitest-environment happy-dom
/** The texture of an SVG is one for each engine, and its memory comes back (#81). Its pixels: `tests/e2e`. */
import { defineActor, definePrefab, useActor } from "#gwen/actor";
import { defineScene, onEnter } from "#gwen/scene";
import type { ImageLook, VisualHandle } from "@gwenjs/schema";
import type { Camera, Scene } from "three";
import { Mesh, ShaderMaterial, Texture } from "three";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { preloadImage, useImage } from "../src/visual.js";
import { closeSessions, navigate, openSession, startOn } from "./support/host.js";

const IMAGE = { kind: "image", key: "ship", url: "/ship.svg" } as const;
const PNG = { kind: "image", key: "dot", url: "/dot.png" } as const;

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

/** A file without a look keeps its texture for this many pictures of the game. */
const KEPT = 120;

/** A game with two scenes, which draws its ships on the sky, and nothing in its cave. */
async function open(looks: readonly ImageLook[]) {
  const session = await openSession(true, 60, true);
  const { engine } = session.handle;
  await engine.use(
    session.plugin({ createRenderer: () => ({ ...session.stub.renderer, render }) }),
  );
  const handles: VisualHandle<ImageLook>[] = [];
  const Ship = defineActor(
    "VectorShip",
    definePrefab([]),
    (look: ImageLook) => void handles.push(useImage(look)),
  );
  await engine.use(Ship.plugin);
  for (const { image } of looks) await engine.run(() => preloadImage(image));
  await engine.run(() => preloadImage(PNG));
  const sky = defineScene("sky", () => {
    const ships = useActor(Ship);
    onEnter(() => {
      for (const look of looks) ships.spawn(look);
    });
  });
  await startOn(
    session,
    sky,
    defineScene("cave", () => {}),
  );
  const draw = (pictures: number): Promise<void> => session.handle.advance(pictures, 1 / 60);
  await draw(2);
  const { scene } = engine.inject("renderer:three");
  const [texture] = texturesOf(scene);
  if (texture === undefined) throw new Error("no texture");
  const freed = vi.fn();
  texture.addEventListener("dispose", freed);
  return { session, scene, texture, freed, handles, draw };
}

it("two engines have each their own texture of an SVG, and a scene that is left gives back what it took", async () => {
  // The screen has two pixels for one unit.
  const [large, small] = [
    await open([{ image: IMAGE, w: 160 }]),
    await open([{ image: IMAGE, w: 20 }]),
  ];
  expect(levels(large.texture)).toEqual([320, 160, 80, 40]);
  expect(levels(small.texture)).toEqual([]);
  await navigate(large.session, (scenes) => scenes.replace("cave"));
  expect(texturesOf(large.scene)).toEqual([]);
  expect(levels(large.texture), "a look that comes back finds it").toEqual([320, 160, 80, 40]);
  await large.draw(KEPT);
  expect(levels(large.texture)).toEqual([]);
  expect(large.freed).toHaveBeenCalledTimes(1);
  expect(texturesOf(small.scene)).toEqual([small.texture]);
  expect(small.freed).not.toHaveBeenCalled();
});

it("an engine that stops gives back at once a texture that waits, and leaves no timer", async () => {
  const timers = vi.spyOn(globalThis, "setTimeout");
  const { session, texture, freed, draw } = await open([{ image: IMAGE, w: 160 }]);
  await navigate(session, (scenes) => scenes.replace("cave"));
  await draw(2);
  expect(levels(texture)).toEqual([320, 160, 80, 40]);
  expect(freed).not.toHaveBeenCalled();
  await session.handle.engine.stop();
  expect(freed).toHaveBeenCalled();
  expect(timers.mock.calls.filter(([, delay = 0]) => delay > 0)).toEqual([]);
});

it("a look that takes another file gives back the first one, unless it comes back in time", async () => {
  const { texture, freed, handles, draw } = await open([{ image: IMAGE, w: 160 }]);
  const [ship] = handles;
  for (let i = 0; i < 3; i += 1) {
    ship?.set({ image: PNG });
    await draw(KEPT - 10);
    ship?.set({ image: IMAGE });
    await draw(20);
  }
  expect(freed, "it came back each time").not.toHaveBeenCalled();
  ship?.set({ image: PNG });
  await draw(KEPT + 1);
  expect(levels(texture)).toEqual([]);
  expect(freed).toHaveBeenCalledTimes(1);
});

it("a look with pixelated does not keep the memory that another look of the file took", async () => {
  const { texture, handles, draw } = await open([
    { image: IMAGE, w: 160, pixelated: true },
    { image: IMAGE, w: 80 },
  ]);
  expect(levels(texture)).toEqual([160, 80, 40]);
  handles[1]?.set({ image: PNG });
  await draw(KEPT + 1);
  expect(levels(texture)).toEqual([]);
});

/** SVG files of 64 by 64. Twelve of them at 1024 fill the 64 MiB, but for 0.3 MiB. */
const file = (i: number) => ({ kind: "image", key: `f${i}`, url: `/f${i}.svg` }) as const;
function squares(): void {
  vi.spyOn(HTMLImageElement.prototype, "naturalWidth", "get").mockReturnValue(64);
  vi.spyOn(HTMLImageElement.prototype, "naturalHeight", "get").mockReturnValue(64);
}
/** The texture of a file, and its first level: 64, the file as it is, when it has none. */
const textureOf = (scene: Scene, { url }: { readonly url: string }): Texture => {
  const found = texturesOf(scene).find(
    ({ image }) => image instanceof HTMLImageElement && image.src.endsWith(url),
  );
  if (found === undefined) throw new Error(`no texture of ${url}`);
  return found;
};
const side = ({ mipmaps = [] }: Texture): number => mipmaps[0]?.width ?? 64;

it("when place is missing, the files that wait leave one by one, the first one left first", async () => {
  squares();
  const all = Array.from({ length: 12 }, (_, i) => file(i));
  const { scene, handles, draw } = await open(all.map((image) => ({ image, w: 512 })));
  await draw(20);
  const textures = all.map((image) => textureOf(scene, image));
  expect(textures.map(side)).toEqual(all.map(() => 1024));
  for (const i of [2, 0, 1]) {
    handles[i]?.set({ image: PNG });
    await draw(1);
  }
  handles[3]?.set({ image: file(12) });
  await draw(3);
  expect(side(textureOf(scene, file(12)))).toBe(1024);
  expect(textures.map(side)).toEqual(all.map((_, i) => (i === 2 ? 64 : 1024)));
});

it("a file that has no place even without those that wait takes nothing from them", async () => {
  squares();
  const all = Array.from({ length: 14 }, (_, i) => file(i));
  const { scene, handles, draw } = await open(
    all.map((image, i) => ({ image, w: i === 13 ? 64 : 512 })),
  );
  await draw(20);
  const [blocked, small] = [textureOf(scene, file(12)), textureOf(scene, file(13))];
  expect([side(blocked), side(small)]).toEqual([128, 128]);
  const freed = vi.fn();
  small.addEventListener("dispose", freed);
  handles[13]?.set({ image: PNG });
  await draw(10);
  expect(freed).not.toHaveBeenCalled();
  expect([side(blocked), side(small)]).toEqual([128, 128]);
});
