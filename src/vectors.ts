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

/**
 * The texture of an SVG has one level for each step, each one drawn from the file: the last one is the file as it
 * is. A pixel reads the level of its own size, so a small look beside a large one does not change. No level mixes
 * two parts of the file, as the ones that a card makes do. Hard pixels are those of the file.
 */
const SVG = `uniform sampler2D map; uniform vec2 size;
void main() { vec2 span = vSpot.xy * vCut.zw, across = dFdx(span), down = dFdy(span);
float last = max(0., round(log2(float(textureSize(map, 0).x) / size.x)));
float step = -log2(max(1e-6, min(length(vec2(across.x, down.x)), length(vec2(across.y, down.y)))));
float level = last - clamp(ceil(step - .015), 0., last) * (1. - vSpot.z);
vec2 at = fract(vSpot.xy) * vCut.zw; vec2 edge = min(.5 * size / vec2(textureSize(map, int(level))), .5 * vCut.zw);
at = mix(clamp(at, edge, vCut.zw - edge), floor(at) + .5, vSpot.z);
gl_FragColor = textureLod(map, (vCut.xy + at) / size, level) * vec4(vTone.rgb, 1.) * vTone.a; }`;

/** An SVG file and its texture. */
export interface Vector {
  readonly material: ShaderMaterial;
  /** A look draws it. */
  hold(): void;
  /** That look ends. The last one gives back what the texture took over the file. */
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

/** The files of one renderer, with `undefined` for a file that is no SVG, and the bytes that they took. */
interface Files {
  readonly known: Map<HTMLImageElement, Vector | undefined>;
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

/** How many pixels of the screen one pixel of the file takes, at most. 0: the look is out of the view. */
function scaleOf({ place, spot, cut }: Corners, v: number, camera: ViewCamera): number {
  const { elements: m } = camera.clip;
  for (let i = 0; i < 3; i += 1) {
    const [x, y] = [place.getX(v + i), place.getY(v + i)];
    clip[i * 3] = m[0] * x + m[4] * y + m[12];
    clip[i * 3 + 1] = m[1] * x + m[5] * y + m[13];
    clip[i * 3 + 2] = m[3] * x + m[7] * y + m[15];
  }
  const [x0 = 0, y0 = 0, d0 = 0, x1 = 0, y1 = 0, d1 = 0, x2 = 0, y2 = 0, d2 = 0] = clip;
  const [x3, y3, d3] = [x1 + x2 - x0, y1 + y2 - y0, d1 + d2 - d0];
  if (!(Math.min(d0, d1, d2, d3) > 0)) return 0;
  if (x0 > d0 && x1 > d1 && x2 > d2 && x3 > d3) return 0;
  if (-x0 > d0 && -x1 > d1 && -x2 > d2 && -x3 > d3) return 0;
  if (y0 > d0 && y1 > d1 && y2 > d2 && y3 > d3) return 0;
  if (-y0 > d0 && -y1 > d1 && -y2 > d2 && -y3 > d3) return 0;
  const [w, h] = [camera.width / 2, camera.height / 2];
  const across = Math.hypot((x1 / d1 - x0 / d0) * w, (y1 / d1 - y0 / d0) * h);
  const down = Math.hypot((x2 / d2 - x0 / d0) * w, (y2 / d2 - y0 / d0) * h);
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
  /** Every level over the file, for a first level of `times` the file. */
  const bytes = (times: number): number => (w * h * 16 * (times * times - 1)) / 3;
  const drawn = (times: number): HTMLCanvasElement => {
    const canvas = source.ownerDocument.createElement("canvas");
    [canvas.width, canvas.height] = [w * times, h * times];
    canvas.getContext("2d")?.drawImage(source, 0, 0, canvas.width, canvas.height);
    return canvas;
  };
  const resize = (next: number): void => {
    all.bytes += bytes(next) - bytes(scale);
    scale = next;
    const levels: (HTMLCanvasElement | HTMLImageElement)[] = [];
    for (let times = next; times > 1; times /= 2) levels.push(drawn(times));
    // three.js gives a texture its size once: the card needs another one.
    map.dispose();
    Object.assign(map, { mipmaps: next > 1 ? [...levels, source] : [] });
    map.needsUpdate = true;
  };
  return {
    material,
    hold: () => void (looks += 1),
    release() {
      looks -= 1;
      if (looks === 0 && scale > 1) resize(1);
    },
    see(corners, v, camera) {
      if (!camera.turn.free || scale * 2 * Math.max(w, h) > MOST_SIDE) return;
      if (fits(corners, v, camera, scale * ROOM)) return;
      const wanted = scaleOf(corners, v, camera) / ROOM;
      let next = scale;
      while (next < wanted && next * 2 * Math.max(w, h) <= MOST_SIDE) next *= 2;
      while (next > scale && all.bytes - bytes(scale) + bytes(next) > MOST_BYTES) next /= 2;
      if (next === scale) return;
      camera.turn.free = false;
      resize(next);
    },
  };
}

/** The SVG in `source`, or nothing when it is another kind of file. */
export function vectorOf(
  service: ThreeRendererService,
  source: HTMLImageElement,
): Vector | undefined {
  const all = files.get(service) ?? { known: new Map(), bytes: 0 };
  files.set(service, all);
  if (!all.known.has(source))
    all.known.set(source, isSvgPicture(source) ? createVector(service, source, all) : undefined);
  return all.known.get(source);
}
