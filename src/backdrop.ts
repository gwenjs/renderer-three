/**
 * What `#gwen/backdrop` links to when this renderer draws the level of the game: maps of tiles and
 * pictures of scenery, behind and in front of the looks.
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
import type { BackdropEntry, BackdropHandle, BackdropStyle, SceneryLook } from "@gwenjs/schema";
import {
  BufferAttribute,
  BufferGeometry,
  DataTexture,
  DoubleSide,
  Group,
  Mesh,
  RGIntegerFormat,
  ShaderMaterial,
  Sphere,
  Uniform,
  UnsignedShortType,
  Vector2,
} from "three";
import "./augment.js";
import { drawWithoutCamera } from "./flat-views.js";
import { pictureMaterial, told } from "./pictures.js";
import type { ThreeRendererService } from "./types.js";
import { VECTOR, vectorOf } from "./vectors.js";
import { ViewCamera } from "./view-camera.js";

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
 * In texels. When the centre of a pixel is on the line between two texels, or two tiles, a graphics card rounds it to
 * one side or the other along one column of the screen. This puts all the column on one side. Measured on the software
 * card of Mesa: .0001 is not enough, .0003 is. A camera can still put a centre on the line that is moved: it is rare.
 */
const SHIFT = ".001";
/**
 * One rectangle of `cells` pieces, each of the size `tile`: the tiles of a map, or a picture. It is cut
 * to what an orthographic camera sees: on a larger one a graphics card rounds more, and cuts a line of
 * texels in two (the software card of the CI does not). An `endless` axis is as long as what any camera
 * sees: the box of the points where the edges of its view cross the plane of the level.
 * `cameraPosition` is of the camera that draws: one a viewport.
 * `cell` counts from `first`, the first piece in the view: `SHIFT` is under the last digit of a large number. `max`
 * changes no value: without it the compiler of Mesa adds `SHIFT` to the large `low` first, and it is lost.
 * `edge` is the same for all the pixels: a card without a GPU would pay for it at each one.
 */
const VERTEX = `uniform vec2 at, rest, tile, cells, endless, size; uniform sampler2D map;
varying vec2 cell; flat varying vec2 edge, first;
void main() { edge = min(.5 * size / vec2(textureSize(map, 0)), .5 * tile);
vec2 start = at + cameraPosition.xy * rest, low = vec2(0.), end = cells * tile, high = end;
bool ortho = projectionMatrix[3][3] == 1.; if (ortho || endless != vec2(0.)) {
mat4 back = inverse(viewMatrix) * inverse(projectionMatrix); vec3 ends[8]; vec2 least = vec2(1e9), most = -least;
for (int i = 0; i < 8; i++) { vec4 p = back * vec4(vec3(i & 1, i >> 1 & 1, i >> 2) * vec3(2.02, 2.02, 2.) - vec3(1.01, 1.01, 1.), 1.); ends[i] = p.xyz / p.w; }
for (int i = 0; i < 8; i++) for (int k = 1; k < 8; k *= 2) { vec3 a = ends[i], b = ends[i | k]; if (a.z * b.z > 0. || a.z == b.z) continue;
vec2 p = mix(a, b, a.z / (a.z - b.z)).xy - start; least = min(least, p); most = max(most, p); }
if (ortho) { low = clamp(least, low, end); high = clamp(most, vec2(0.), end); }
low = mix(low, least, endless); high = mix(high, most, endless); }
first = floor(low / tile); vec2 zero = first * tile; cell = (mix(max(low - zero, 0.), max(high - zero, 0.), position.xy) + ${SHIFT}) / tile;
gl_Position = projectionMatrix * viewMatrix * vec4(start + mix(low, high, position.xy), 0., 1.); }`;

/**
 * `from` is the place of the piece in the picture, which is read inside of the piece only: not even
 * half a texel of the next one, which the filter mixes. A texel is more than one pixel when three.js
 * shrinks a file that is over the limit of the GPU.
 */
const fragment = (
  from: string,
): string => `precision highp usampler2D; uniform sampler2D map; uniform usampler2D tiles;
uniform vec2 size, tile, cells, endless; uniform float opacity, hard; varying vec2 cell; flat varying vec2 edge, first;
#ifdef VECTOR
${VECTOR}
#endif
void main() {
#ifdef VECTOR
vec2 across = dFdx(cell * tile), down = dFdy(cell * tile);
#endif
vec2 place = mix(clamp(floor(cell), -first, cells - 1. - first), floor(cell), endless); ${from}
vec2 inside = clamp(cell - place, 0., 1.) * tile;
vec2 texel = min(floor(inside), tile - 1.) + .5;
#ifdef VECTOR
gl_FragColor = vectorAt(across, down, from, tile, inside - ${SHIFT}, texel, hard) * opacity; }
#else
gl_FragColor = texture2D(map, (from + mix(clamp(inside - ${SHIFT}, edge, tile - edge), texel, hard)) / size) * opacity; }
#endif`;

/** What a texel says when the map has no tile there. */
const NONE = 65535;
/**
 * A texel is the column and the row of a tile in the picture. The texture is the map, or with `LONG`, for a map that
 * has a side over the limit of the card, its tiles one after the other.
 */
const TILES = /* @__PURE__ */ fragment(`
#ifdef LONG
ivec2 whole = ivec2(place + first); int i = whole.y * int(cells.x) + whole.x; int side = textureSize(tiles, 0).x; ivec2 spot = ivec2(i % side, i / side);
#else
ivec2 spot = ivec2(place + first);
#endif
uvec2 piece = texelFetch(tiles, spot, 0).rg; if (piece.x == ${NONE}u) discard; vec2 from = vec2(piece) * tile;`);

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
  endless: { value: new Vector2() },
  hard: { value: pixelated ? 1 : 0 },
  tiles: new Uniform<DataTexture | null>(null),
});

/** Further than any camera sees. */
const FAR = 1e7;
/** Where one axis of `own` starts and ends in the world, for a camera at `eye`. */
function spanOf(
  { at, rest, tile, cells, endless }: Layer["own"],
  axis: "x" | "y",
  eye: number,
): [start: number, end: number] {
  if (endless.value[axis] === 1) return [eye - FAR, eye + FAR];
  const start = at.value[axis] + eye * rest.value[axis];
  return [start, start + cells.value[axis] * tile.value[axis]];
}

/** The renderers that draw with no camera too. When the looks ask for it as well, nothing changes. */
const flat = /* @__PURE__ */ new WeakSet<ThreeRendererService>();

/** `open` runs once, with the picture: it gives its size to the rectangle. False: nothing is drawn. */
function useBackdrop(
  caller: string,
  look: Omit<SceneryLook, "repeat">,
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
  // Empty: a `Raycaster` does not hit it.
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
  let held: ReturnType<typeof vectorOf>;
  onCleanup(() => {
    ended = true;
    held?.release();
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
    const vector = vectorOf(service, source);
    Object.assign(
      material.uniforms,
      (vector ?? pictureMaterial(service, source)).material.uniforms,
    );
    if (vector !== undefined) material.defines["VECTOR"] = 1;
    if (look.pixelated !== true && vector !== undefined) {
      held = vector;
      held.hold();
      mesh.onBeforeRender = (_renderer, _scene, camera) => {
        if (!(camera instanceof ViewCamera)) return;
        const { elements: m } = camera.matrixWorld;
        vector.seeBox(spanOf(own, "x", m[12]), spanOf(own, "y", m[13]), camera);
      };
    }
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

/** The `pieces` as the shader reads them, `side` in a row of the texture. */
function textureOf(pieces: Uint16Array<ArrayBuffer>, side: number): DataTexture {
  const rows = pieces.length / 2 / side;
  const texture = new DataTexture(pieces, side, rows, RGIntegerFormat, UnsignedShortType);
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
    const { onBeforeRender } = mesh;
    mesh.onBeforeRender = (...given) => {
      const { maxTextureSize } = given[0].capabilities;
      mesh.onBeforeRender = onBeforeRender;
      onBeforeRender.apply(mesh, given);
      const long = Math.max(columns, rows) > maxTextureSize;
      const side = long ? Math.ceil(Math.sqrt(count)) : columns;
      if (side > maxTextureSize) {
        own.tiles.value = textureOf(new Uint16Array(2), 1);
        mesh.geometry.setDrawRange(0, 0);
        if (fault !== undefined) return;
        const what = `The map of ${columns} x ${rows} has more than the ${maxTextureSize ** 2} tiles that this graphics card can hold.`;
        const hint = __GWEN_DEV__ ? "Cut it in several maps, each with its `at`." : undefined;
        const error = new GwenError(RendererErrorCodes.TILES_INVALID, what, { hint });
        tell(error.code, error.message, error);
        return;
      }
      // three.js looks for the program of this first drawing after this call.
      if (long) mesh.material.defines["LONG"] = 1;
      const across = Math.floor(picture.width / size);
      const pieces = new Uint16Array(2 * side * Math.ceil(count / side));
      for (let i = 0; i < count; i += 1) {
        const tile = getBackdropTile(grid, i % columns, Math.floor(i / columns), picture) - 1;
        pieces[2 * i] = tile < 0 ? NONE : tile % across;
        pieces[2 * i + 1] = tile / across;
      }
      own.tiles.value = textureOf(pieces, side);
    };
    return true;
  });
};

const PICTURE = /* @__PURE__ */ fragment("vec2 from = vec2(0.);");

/** Draw a picture of the scenery. Call it in a scene, a system or an actor. */
export const useScenery: BackdropEntry["useScenery"] = (look) => {
  const without = (axis: "x" | "y"): number => Number([axis, "both"].includes(look.repeat ?? ""));
  return useBackdrop("useScenery", look, PICTURE, ({ own }, { naturalWidth, naturalHeight }) => {
    own.tile.value.set(naturalWidth, naturalHeight);
    own.endless.value.set(without("x"), without("y"));
    return true;
  });
};
