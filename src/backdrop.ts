/**
 * The level of the game, drawn by this renderer: maps of tiles, behind and in front of the looks.
 *
 * @module
 */
import { onCleanup, useEngine } from "#gwen/core";
import { useService } from "#gwen/system";
import {
  getBackdropTile,
  getPictureName,
  getTileGridFault,
  pictureOf,
  RendererErrorCodes,
  useOwnerVisibility,
} from "@gwenjs/renderer-core";
import { GwenError } from "@gwenjs/schema";
import type { BackdropEntry, BackdropHandle, BackdropStyle, TilesLook } from "@gwenjs/schema";
import {
  BufferAttribute,
  BufferGeometry,
  DataTexture,
  DoubleSide,
  Group,
  Mesh,
  RedIntegerFormat,
  ShaderMaterial,
  Sphere,
  Uniform,
  UnsignedIntType,
  Vector2,
} from "three";
import "./augment.js";
import { drawWithoutCamera } from "./flat-views.js";
import { pictureMaterial, told } from "./pictures.js";
import type { ThreeRendererService } from "./types.js";

export type {
  AssetRef,
  BackdropHandle,
  BackdropStyle,
  SceneryLook,
  TileGrid,
  TilesHandle,
  TilesLook,
} from "@gwenjs/schema";

/**
 * One rectangle: what an orthographic camera sees of the map. On a larger one a graphics card rounds
 * more, and cuts a line of texels in two. `cameraPosition` is of the camera that draws: one a viewport.
 */
const VERTEX = `uniform vec2 at, rest, tile, cells; varying vec2 cell;
vec2 seen(mat4 back, float x, float y) { vec4 a = back * vec4(x, y, -1., 1.), b = back * vec4(x, y, 1., 1.); return mix(a, b, a.z / (a.z - b.z)).xy; }
void main() { vec2 start = at + cameraPosition.xy * rest, low = vec2(0.), end = cells * tile, high = end;
if (projectionMatrix[3][3] == 1.) { mat4 m = inverse(projectionMatrix * viewMatrix); vec2 a = seen(m, -1.01, -1.01), b = seen(m, 1.01, -1.01), c = seen(m, -1.01, 1.01), d = seen(m, 1.01, 1.01);
low = clamp(min(min(a, b), min(c, d)) - start, low, end); high = clamp(max(max(a, b), max(c, d)) - start, vec2(0.), end); }
vec2 place = mix(low, high, position.xy); cell = place / tile;
gl_Position = projectionMatrix * viewMatrix * vec4(start + place, 0., 1.); }`;

/**
 * The numbers of the tiles are one after the other, over the rows of their texture. The picture is
 * read inside of the tile only: not even half a texel of the next one, which the filter mixes. A
 * texel is more than one pixel when three.js shrinks a file that is over the limit of the GPU.
 */
const TILES = `precision highp usampler2D; uniform sampler2D map; uniform usampler2D tiles;
uniform vec2 size, tile, cells; uniform float opacity, hard; varying vec2 cell;
void main() { vec2 place = clamp(floor(cell), vec2(0.), cells - 1.);
int i = int(place.y) * int(cells.x) + int(place.x); int side = textureSize(tiles, 0).x;
int n = int(texelFetch(tiles, ivec2(i % side, i / side), 0).r) - 1; if (n < 0) discard;
int across = int(size.x) / int(tile.x); vec2 from = vec2(n % across, n / across) * tile;
vec2 inside = clamp(cell - place, 0., 1.) * tile; vec2 edge = min(.5 * size / vec2(textureSize(map, 0)), .5 * tile);
inside = mix(clamp(inside, edge, tile - edge), min(floor(inside), tile - 1.) + .5, hard);
gl_FragColor = texture2D(map, (from + inside) / size) * opacity; }`;

/** One backdrop, as what draws its picture sees it. */
interface Layer {
  readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  readonly own: ReturnType<typeof uniformsOf>;
  tell(code: string, message: string, error: unknown): void;
}

const uniformsOf = (pixelated = false) => ({
  at: { value: new Vector2() },
  rest: { value: new Vector2() },
  opacity: { value: 1 },
  tile: { value: new Vector2(1, 1) },
  cells: { value: new Vector2(1, 1) },
  hard: { value: pixelated ? 1 : 0 },
  tiles: new Uniform<DataTexture | null>(null),
});

/** The renderers that draw with no camera too. When the looks ask for it as well, nothing changes. */
const flat = /* @__PURE__ */ new WeakSet<ThreeRendererService>();

/** `open` runs once, with the picture: it gives its size to the rectangle. False: nothing is drawn. */
function useBackdrop(
  caller: string,
  look: Omit<TilesLook, "grid">,
  shader: string,
  open: (layer: Layer, source: HTMLImageElement) => boolean,
): BackdropHandle {
  const engine = useEngine(caller);
  const service = useService("renderer:three");
  if (!flat.has(service)) {
    flat.add(service);
    drawWithoutCamera(engine, service, useService("viewportManager"), useService("screenService"));
  }
  const own = uniformsOf(look.pixelated);
  const material = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: shader,
    uniforms: own,
    premultipliedAlpha: true,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    side: DoubleSide,
  });
  const geometry = new BufferGeometry();
  const corners = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0]);
  geometry.setAttribute("position", new BufferAttribute(corners, 3));
  geometry.setIndex([0, 2, 1, 1, 2, 3]);
  // Empty: a `Raycaster` does not hit a map.
  geometry.boundingSphere = new Sphere();
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  // three.js sorts by the group first: behind and in front of the looks, whatever their orders.
  const side = new Group();
  side.renderOrder = look.front === true ? 1 : -1;
  side.add(mesh);

  let [ended, ready, present, visible] = [false, false, false, true];
  const show = (): void => void (mesh.visible = ready && present && visible);
  // First: outside of an owner, it throws and nothing is left behind.
  useOwnerVisibility(caller, (shown) => {
    present = shown;
    show();
  });
  onCleanup(() => {
    ended = true;
    side.removeFromParent();
    geometry.dispose();
    material.dispose();
    own.tiles.value?.dispose();
  });
  service.scene.add(side);
  const set = (change: BackdropStyle): void => {
    const { at, parallax, order, opacity } = change;
    if (at !== undefined) own.at.value.set(at[0], at[1]);
    if (parallax !== undefined) own.rest.value.set(1 - parallax[0], 1 - parallax[1]);
    if (order !== undefined) mesh.renderOrder = order;
    if (opacity !== undefined) own.opacity.value = opacity;
    visible = change.visible ?? visible;
    show();
  };
  set(look);
  const layer: Layer = {
    mesh,
    own,
    tell: (code, message, error) =>
      engine.errors.emit({
        level: "error",
        code,
        message,
        source: "@gwenjs/renderer-three",
        error,
        context: { url: look.image.url },
      }),
  };
  const picture = pictureOf(engine, look.image);
  const draw = (): void => {
    const { source } = picture;
    if (ended || source === undefined) return;
    Object.assign(material.uniforms, pictureMaterial(service, source).uniforms);
    ready = open(layer, source);
    show();
  };
  if (picture.source !== undefined) draw();
  else
    picture.ready.then(draw, (error: unknown) => {
      if (ended || told.has(picture)) return;
      told.add(picture);
      const message = `The picture "${getPictureName(look.image)}" is not drawn.`;
      layer.tell(RendererErrorCodes.IMAGE_LOAD_FAILED, message, error);
    });
  return { set };
}

/** `numbers` as the shader reads them, `side` in a row of the texture. */
function textureOf(numbers: Uint32Array<ArrayBuffer>, side: number): DataTexture {
  const rows = numbers.length / side;
  const texture = new DataTexture(numbers, side, rows, RedIntegerFormat, UnsignedIntType);
  texture.needsUpdate = true;
  return texture;
}

/** Draw a map of tiles, read now. Call it in a scene, a system or an actor. */
export const useTiles: BackdropEntry["useTiles"] = (look) => {
  const wrong = getTileGridFault(look.grid);
  if (wrong !== undefined) throw wrong;
  const { tiles, mapWidthTiles: columns, mapHeightTiles: rows, tileSizePx: size = 16 } = look.grid;
  const copy = { tiles: Float64Array.from(tiles), mapWidthTiles: columns, mapHeightTiles: rows };
  const grid = { ...copy, tileSizePx: size };
  const count = columns * rows;
  return useBackdrop("useTiles", look, TILES, ({ mesh, own, tell }, source) => {
    if (![columns, rows, size].every((side) => Number.isInteger(side) && side > 0)) return false;
    own.tile.value.set(size, size);
    own.cells.value.set(columns, rows);
    const picture = { ref: look.image, width: source.naturalWidth, height: source.naturalHeight };
    const fault = getTileGridFault(grid, picture);
    if (fault !== undefined) tell(fault.code, fault.message, fault);
    // The first drawing knows what the graphics card can hold.
    mesh.onBeforeRender = ({ capabilities: { maxTextureSize } }) => {
      mesh.onBeforeRender = () => {};
      const side = Math.ceil(Math.sqrt(count));
      if (side > maxTextureSize) {
        own.tiles.value = textureOf(new Uint32Array(1), 1);
        mesh.geometry.setDrawRange(0, 0);
        if (fault !== undefined) return;
        const what = `The map of ${columns} x ${rows} has more than the ${maxTextureSize ** 2} tiles that this graphics card can hold.`;
        const hint = __GWEN_DEV__ ? "Cut it in several maps, each with its `at`." : undefined;
        const error = new GwenError(RendererErrorCodes.TILES_INVALID, what, { hint });
        tell(error.code, error.message, error);
        return;
      }
      const numbers = new Uint32Array(side * Math.ceil(count / side));
      for (let i = 0; i < count; i += 1)
        numbers[i] = getBackdropTile(grid, i % columns, Math.floor(i / columns), picture);
      own.tiles.value = textureOf(numbers, side);
    };
    return true;
  });
};

/** Draw a picture of the scenery. Call it in a scene, a system or an actor. */
export const useScenery: BackdropEntry["useScenery"] = () => ({ set() {} });
