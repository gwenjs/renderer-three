import { isSvgPicture } from "@gwenjs/renderer-core";
import { LinearMipmapNearestFilter } from "three";
import type { BufferAttribute, ShaderMaterial } from "three";
import { pictureMaterial } from "./pictures.js";
import type { ThreeRendererService } from "./types.js";
import type { ViewCamera } from "./view-camera.js";

/** An SVG grows by steps of two, up to this side, in pixels. */
const MOST_SIDE = 1024;
/** A texture is large enough up to this much over its size: the numbers of a card are not exact. */
const ROOM = 1.01;
/** What all the SVG of one renderer take on the card once they are larger than their files. */
const MOST_BYTES = 64 * 2 ** 20;
/** For how many pictures of the game a file that nothing draws keeps its texture, unless another one needs the place. */
const KEPT = 120;

/**
 * The texture of an SVG has one level for each step, each one drawn from the file: the last one is the file as it
 * is. A pixel reads the level of its own size, so a small look beside a large one does not change. No level mixes
 * two parts of the file, as the ones that a card makes do. Hard pixels are those of the file. The side that shows
 * the file larger picks the level: along the other one, a pixel takes up to 8 places, for 16 texels. A texel is
 * more than one pixel of the file when three.js shrinks it to the limit of the GPU.
 * In pixels of the file: `across` and `down` are the steps to the next pixel of the screen, taken before any `discard`,
 * and `at` is the place in the `part` that starts at `from`. With hard pixels, `texel` is read.
 */
export const VECTOR = `vec4 vectorAt(vec2 across, vec2 down, vec2 from, vec2 part, vec2 at, vec2 texel, float hard) {
vec2 wide = vec2(length(vec2(across.x, down.x)), length(vec2(across.y, down.y)));
float last = max(0., round(log2(float(textureSize(map, 0).x) / size.x)));
float step = clamp(ceil(-log2(max(1e-6, min(wide.x, wide.y))) - .015), 0., last) * (1. - hard);
vec2 edge = .5 * min(part, size / vec2(textureSize(map, int(last - step))));
vec2 row = wide.x > wide.y ? vec2(wide.x, 0.) : vec2(0., wide.y);
float count = step > 0. ? clamp(ceil(max(row.x, row.y) * exp2(step) * .5 - .015), 1., 8.) : 1.;
vec4 sum = vec4(0.);
for (float i = .5; i < count; i += 1.) { vec2 place = at + row * (i / count - .5);
sum += textureLod(map, (from + mix(clamp(place, edge, part - edge), texel, hard)) / size, last - step); }
return sum / count; }`;
const SVG = `uniform sampler2D map; uniform vec2 size; ${VECTOR}
void main() { vec2 span = vSpot.xy * vCut.zw, at = fract(vSpot.xy) * vCut.zw;
gl_FragColor = vectorAt(dFdx(span), dFdy(span), vCut.xy, vCut.zw, at, floor(at) + .5, vSpot.z) * vec4(vTone.rgb, 1.) * vTone.a; }`;

/** An SVG file and its texture. */
export interface Vector {
  readonly material: ShaderMaterial;
  /** A look, a map or a picture of scenery draws it. */
  hold(): void;
  /** That one ends. Some pictures after the last one, what the texture took over the file is given back. */
  release(): void;
  /** `camera` draws the look whose first corner is `v`: the texture grows if the screen shows it larger. */
  see(corners: Corners, v: number, camera: ViewCamera): void;
  /** The same for a box of the world, one unit for one pixel of the file. */
  seeBox(across: Span, down: Span, camera: ViewCamera): void;
}

/** Where a box starts and ends on one axis. */
type Span = readonly [start: number, end: number];

/** The buffers of the looks of one order. */
export interface Corners {
  readonly place: BufferAttribute;
  readonly spot: BufferAttribute;
  readonly cut: BufferAttribute;
}

/** The SVG of one renderer, and the bytes that they took. */
interface Files {
  readonly known: Map<HTMLImageElement, Vector>;
  /** The files that nothing reads over their size, the first one left first, by what gives their texture back. */
  readonly left: Map<() => void, { readonly size: number; pictures: number }>;
  bytes: number;
}
const files = /* @__PURE__ */ new WeakMap<ThreeRendererService, Files>();

/** Where the four corners of a look are for the camera: x, y and depth of each. */
const clip = /* @__PURE__ */ new Float64Array(12);

/** A flat camera shows the look at `scale` pixels for one of the file, or less. All that most looks pay. */
function fits(corners: Corners, v: number, camera: ViewCamera, scale: number): boolean {
  const { elements: m } = camera.clip;
  if (camera.projectionMatrix.elements[15] !== 1) return false;
  const [place, spot, cut] = [corners.place.array, corners.spot.array, corners.cut.array];
  const [x, y] = [place[v * 2] ?? 0, place[v * 2 + 1] ?? 0];
  const [w, h] = [camera.width / 2, camera.height / 2];
  for (let axis = 0; axis < 2; axis += 1) {
    const end = (v + 1 + axis) * 2;
    const [dx, dy] = [(place[end] ?? 0) - x, (place[end + 1] ?? 0) - y];
    const [sx, sy] = [(m[0] * dx + m[4] * dy) * w, (m[1] * dx + m[5] * dy) * h];
    const copies = (spot[(v + 1 + axis) * 3 + axis] ?? 0) - (spot[v * 3 + axis] ?? 0);
    const most = copies * (cut[v * 4 + 2 + axis] ?? 0) * scale;
    if (sx * sx + sy * sy > most * most) return false;
  }
  return true;
}

/** How many pixels of the screen a step of (ax, ay, ad) takes, from a point at (x, y) and the depth d. */
function stretch(
  x: number,
  y: number,
  d: number,
  ax: number,
  ay: number,
  ad: number,
  { width, height }: ViewCamera,
) {
  const most = 2 * d * d;
  return Math.hypot(((ax * d - x * ad) * width) / most, ((ay * d - y * ad) * height) / most);
}

/** A point for the camera: in the view, each of x and y is between -d and d. */
interface Point {
  readonly x: number;
  readonly y: number;
  readonly d: number;
}
/** How far a point is inside of each side of a view. What is behind the camera is outside of two of them. */
const INSIDE: readonly ((point: Point) => number)[] = [
  ({ x, d }) => d - x,
  ({ x, d }) => d + x,
  ({ y, d }) => d - y,
  ({ y, d }) => d + y,
];

/** How many pixels of the screen a unit of the world takes, at most, where the view shows the box. 0: nowhere. */
function unitOn([x0, x1]: Span, [y0, y1]: Span, camera: ViewCamera, enough: number): number {
  const { elements: m } = camera.clip;
  const most = ({ x, y, d }: Point): number =>
    Math.max(
      stretch(x, y, d, m[0], m[1], m[3], camera),
      stretch(x, y, d, m[4], m[5], m[7], camera),
    );
  // A flat camera has one size for all. Most of the time, it is enough.
  if (camera.projectionMatrix.elements[15] === 1 && most({ x: 0, y: 0, d: 1 }) <= enough) return 0;
  const at = (x: number, y: number): Point => ({
    x: m[0] * x + m[4] * y + m[12],
    y: m[1] * x + m[5] * y + m[13],
    d: m[3] * x + m[7] * y + m[15],
  });
  let shape = [at(x0, y0), at(x1, y0), at(x1, y1), at(x0, y1)];
  for (const inside of INSIDE)
    shape = shape.flatMap((point, i) => {
      const last = shape.at(i - 1) ?? point;
      const [a, b] = [inside(last), inside(point)];
      const cut = a / (a - b);
      const mix = (from: number, to: number): number => from + (to - from) * cut;
      const edge = { x: mix(last.x, point.x), y: mix(last.y, point.y), d: mix(last.d, point.d) };
      return [...(a > 0 === b > 0 ? [] : [edge]), ...(b > 0 ? [point] : [])];
    });
  return Math.max(0, ...shape.map(most));
}

/**
 * How many pixels of the screen one pixel of the file takes at a corner of the look, at most. 0: the look is out of
 * the view. A look that goes behind the camera comes as close as can be: there is no limit.
 */
function scaleOf({ place, spot, cut }: Corners, v: number, camera: ViewCamera): number {
  const { elements: m } = camera.clip;
  for (let i = 0; i < 4; i += 1) {
    const [x, y] = [place.getX(v + i), place.getY(v + i)];
    clip[i * 3] = m[0] * x + m[4] * y + m[12];
    clip[i * 3 + 1] = m[1] * x + m[5] * y + m[13];
    clip[i * 3 + 2] = m[3] * x + m[7] * y + m[15];
  }
  const [x0 = 0, y0 = 0, d0 = 0, x1 = 0, y1 = 0, d1 = 0, x2 = 0, y2 = 0, d2 = 0] = clip;
  const [x3 = 0, y3 = 0, d3 = 0] = clip.subarray(9);
  if (!(Math.max(d0, d1, d2, d3) > 0)) return 0;
  if (x0 > d0 && x1 > d1 && x2 > d2 && x3 > d3) return 0;
  if (-x0 > d0 && -x1 > d1 && -x2 > d2 && -x3 > d3) return 0;
  if (y0 > d0 && y1 > d1 && y2 > d2 && y3 > d3) return 0;
  if (-y0 > d0 && -y1 > d1 && -y2 > d2 && -y3 > d3) return 0;
  if (!(Math.min(d0, d1, d2, d3) > 0)) return Number.POSITIVE_INFINITY;
  const [ax, ay, ad, bx, by, bd] = [x1 - x0, y1 - y0, d1 - d0, x2 - x0, y2 - y0, d2 - d0];
  let [across, down] = [0, 0];
  for (let i = 0; i < 12; i += 3) {
    const [x, y, d] = [clip[i] ?? 0, clip[i + 1] ?? 0, clip[i + 2] ?? 0];
    across = Math.max(across, stretch(x, y, d, ax, ay, ad, camera));
    down = Math.max(down, stretch(x, y, d, bx, by, bd, camera));
  }
  return Math.max(
    across / Math.abs((spot.getX(v + 1) - spot.getX(v)) * cut.getZ(v)),
    down / Math.abs((spot.getY(v + 2) - spot.getY(v)) * cut.getW(v)),
  );
}

function createVector(service: ThreeRendererService, source: HTMLImageElement, all: Files): Vector {
  const { material, map } = pictureMaterial(service, source, SVG);
  map.minFilter = LinearMipmapNearestFilter;
  const { naturalWidth: w, naturalHeight: h } = source;
  let [users, scale] = [0, 1];
  /** The level that three.js sends to the card: it asks for it twice. */
  let sent: { readonly times: number; readonly canvas: HTMLCanvasElement } | undefined;
  map.onUpdate = () => (sent = undefined);
  /** Every level over the file, for a first level of `times` the file. */
  const bytes = (times: number): number => (w * h * 16 * (times * times - 1)) / 3;
  const drawn = (times: number): HTMLCanvasElement => {
    if (sent?.times === times) return sent.canvas;
    const canvas = source.ownerDocument.createElement("canvas");
    [canvas.width, canvas.height] = [w * times, h * times];
    canvas.getContext("2d")?.drawImage(source, 0, 0, canvas.width, canvas.height);
    sent = { times, canvas };
    return canvas;
  };
  const resize = (next: number): void => {
    all.bytes += bytes(next) - bytes(scale);
    scale = next;
    // Drawn when three.js reads it, and not kept: a canvas is empty after the graphics process of the browser dies.
    // three.js takes an image as a level too, which its types do not say.
    const levels: HTMLCanvasElement[] = [];
    for (let times = next; next > 1 && times >= 1; times /= 2)
      Object.defineProperty(levels, levels.length, {
        get: () => (times > 1 ? drawn(times) : source),
      });
    // three.js gives a texture its size once: the card needs another one.
    map.dispose();
    map.mipmaps = levels;
    map.needsUpdate = true;
  };
  const full = (): boolean => scale * 2 * Math.max(w, h) > MOST_SIDE;
  /** A pixel of the file takes `wanted` pixels of the screen of `camera`. */
  const grow = (wanted: number, { turn }: ViewCamera): void => {
    let next = scale;
    while (next < wanted / ROOM && next * 2 * Math.max(w, h) <= MOST_SIDE) next *= 2;
    const over = (given: number): boolean =>
      all.bytes - given - bytes(scale) + bytes(next) > MOST_BYTES;
    let most = 0;
    for (const { size } of all.left.values()) most += size;
    while (next > scale && over(most)) next /= 2;
    // Only as many as it takes, and none when the place would still be missing.
    for (const give of all.left.keys()) if (over(0)) give();
    if (next === scale) return;
    turn.free = false;
    resize(next);
  };
  const leave = (): void => {
    all.left.delete(leave);
    resize(1);
  };
  return {
    material,
    hold() {
      users += 1;
      all.left.delete(leave);
    },
    release() {
      users -= 1;
      if (users === 0 && scale > 1) all.left.set(leave, { size: bytes(scale), pictures: KEPT });
    },
    see(corners, v, camera) {
      if (!camera.turn.free || full() || fits(corners, v, camera, scale * ROOM)) return;
      grow(scaleOf(corners, v, camera), camera);
    },
    seeBox(across, down, camera) {
      if (camera.turn.free && !full()) grow(unitOn(across, down, camera, scale * ROOM), camera);
    },
  };
}

/** The files of `service`, whose pictures say when a file that is left gives its texture back. */
function filesOf(service: ThreeRendererService): Files {
  const found = files.get(service);
  if (found !== undefined) return found;
  const all: Files = { known: new Map(), left: new Map(), bytes: 0 };
  files.set(service, all);
  const { renderViews } = service;
  service.renderViews = (...given) => {
    for (const [give, file] of all.left) if ((file.pictures -= 1) < 1) give();
    renderViews(...given);
  };
  return all;
}

/** The SVG in `source`, or nothing when it is another kind of file. */
export function vectorOf(
  service: ThreeRendererService,
  source: HTMLImageElement,
): Vector | undefined {
  if (!isSvgPicture(source)) return undefined;
  const all = filesOf(service);
  const found = all.known.get(source) ?? createVector(service, source, all);
  all.known.set(source, found);
  return found;
}
