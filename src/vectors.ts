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
/** For how many pictures of the game a file that no look draws keeps its texture, unless another one needs the place. */
const KEPT = 120;

/**
 * The texture of an SVG has one level for each step, each one drawn from the file: the last one is the file as it
 * is. A pixel reads the level of its own size, so a small look beside a large one does not change. No level mixes
 * two parts of the file, as the ones that a card makes do. Hard pixels are those of the file. The side that shows
 * the file larger picks the level: along the other one, a pixel takes up to 8 places, for 16 texels. A texel is
 * more than one pixel of the file when three.js shrinks it to the limit of the GPU.
 */
const SVG = `uniform sampler2D map; uniform vec2 size;
void main() { vec2 span = vSpot.xy * vCut.zw, across = dFdx(span), down = dFdy(span);
vec2 wide = vec2(length(vec2(across.x, down.x)), length(vec2(across.y, down.y)));
float last = max(0., round(log2(float(textureSize(map, 0).x) / size.x)));
float step = clamp(ceil(-log2(max(1e-6, min(wide.x, wide.y))) - .015), 0., last) * (1. - vSpot.z);
vec2 at = fract(vSpot.xy) * vCut.zw, edge = .5 * min(vCut.zw, size / vec2(textureSize(map, int(last - step))));
vec2 row = wide.x > wide.y ? vec2(wide.x, 0.) : vec2(0., wide.y);
float count = step > 0. ? clamp(ceil(max(row.x, row.y) * exp2(step) * .5 - .015), 1., 8.) : 1.;
vec4 sum = vec4(0.);
for (float i = .5; i < count; i += 1.) { vec2 place = at + row * (i / count - .5);
sum += textureLod(map, (vCut.xy + mix(clamp(place, edge, vCut.zw - edge), floor(at) + .5, vSpot.z)) / size, last - step); }
gl_FragColor = sum / count * vec4(vTone.rgb, 1.) * vTone.a; }`;

/** An SVG file and its texture. */
export interface Vector {
  readonly material: ShaderMaterial;
  /** A look draws it. */
  hold(): void;
  /** That look ends. Some pictures after the last one, what the texture took over the file is given back. */
  release(): void;
  /** `camera` draws the look whose first corner is `v`: the texture grows if the screen shows it larger. */
  see(corners: Corners, v: number, camera: ViewCamera): void;
}

/** The buffers of the looks of one order. */
export interface Corners {
  readonly place: BufferAttribute;
  readonly spot: BufferAttribute;
  readonly cut: BufferAttribute;
}

/** The SVG of one renderer, and the bytes that they took. */
interface Files {
  readonly known: Map<HTMLImageElement, Vector>;
  /** The files that no look reads over their size, the first one left first, by what gives their texture back. */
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
    const [w, h] = [camera.width / (2 * d * d), camera.height / (2 * d * d)];
    across = Math.max(across, Math.hypot((ax * d - x * ad) * w, (ay * d - y * ad) * h));
    down = Math.max(down, Math.hypot((bx * d - x * bd) * w, (by * d - y * bd) * h));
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
  let [looks, scale] = [0, 1];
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
  const leave = (): void => {
    all.left.delete(leave);
    resize(1);
  };
  return {
    material,
    hold() {
      looks += 1;
      all.left.delete(leave);
    },
    release() {
      looks -= 1;
      if (looks === 0 && scale > 1) all.left.set(leave, { size: bytes(scale), pictures: KEPT });
    },
    see(corners, v, camera) {
      if (!camera.turn.free || scale * 2 * Math.max(w, h) > MOST_SIDE) return;
      if (fits(corners, v, camera, scale * ROOM)) return;
      const wanted = scaleOf(corners, v, camera) / ROOM;
      let next = scale;
      while (next < wanted && next * 2 * Math.max(w, h) <= MOST_SIDE) next *= 2;
      const over = (given: number): boolean =>
        all.bytes - given - bytes(scale) + bytes(next) > MOST_BYTES;
      let most = 0;
      for (const { size } of all.left.values()) most += size;
      while (next > scale && over(most)) next /= 2;
      // Only as many as it takes, and none when the place would still be missing.
      for (const give of all.left.keys()) if (over(0)) give();
      if (next === scale) return;
      camera.turn.free = false;
      resize(next);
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
