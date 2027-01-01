import type {
  EntityId,
  GwenPluginEngine,
  ScreenInfoStore,
  TransformReader2D,
  TransformRef2D,
  TransformSample2D,
  ViewportStore,
} from "@gwenjs/schema";
import {
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  DynamicDrawUsage,
  Mesh,
  Object3D,
  ShaderMaterial,
  Sphere,
} from "three";
import type { Camera, IUniform } from "three";
import { drawWithoutCamera } from "./flat-views.js";
import { aim, diagonalOf, trim } from "./trim.js";
import type { ThreeRendererService } from "./types.js";
import type { Vector } from "./vectors.js";
import { ViewCamera } from "./view-camera.js";

/** What a look puts in its rectangle. */
export interface Paint {
  /** Width and height, in world units. */
  readonly size: readonly [w: number, h: number];
  /** Red, green, blue and opacity, from 0 to 1. */
  readonly tone: readonly [r: number, g: number, b: number, a: number];
  /** What the shader reads at the left, the top, the right and the bottom, then a flag of the look. */
  readonly spot: readonly [x0: number, y0: number, x1: number, y1: number, flag: number];
  /** The part of the file, in pixels, and the material of the file. None for a box of one colour. */
  readonly cut?: readonly [x: number, y: number, w: number, h: number];
  readonly picture?: ShaderMaterial;
  /** The file when it is an SVG, whose texture grows. None with hard pixels. */
  readonly vector?: Vector | undefined;
}

/** One look as it is drawn: a rectangle around the place of its actor. */
export interface Quad {
  readonly entity: EntityId;
  readonly ref: TransformRef2D;
  /** Its rank among the looks made on this renderer. For equal orders, the last one is in front. */
  readonly rank: number;
  order: number;
  shown: boolean;
  /** Left, top, right and bottom, from the place of the actor. */
  sides: readonly [x0: number, y0: number, x1: number, y1: number];
  paint: Paint;
}

/** The looks of one order: one mesh, so one draw call, and one more for each change of file. */
interface Batch {
  readonly mesh: Mesh<BufferGeometry, ShaderMaterial[]>;
  /** From back to front. */
  readonly quads: Quad[];
  place: BufferAttribute;
  tone: BufferAttribute;
  spot: BufferAttribute;
  cut: BufferAttribute;
  /** How many quads the buffers hold. */
  room: number;
  /** A quad came, left or changed: its colour and its shape are written again. */
  stale: boolean;
  /** The first corner of each picture with hard pixels. */
  readonly hard: number[];
  /** The first corner of each SVG whose texture can grow. */
  readonly vectors: number[];
  /** Those that the last view cut, and the corners of each one as they were. */
  readonly cuts: number[];
  readonly whole: number[];
}

/** The looks of one renderer. */
export interface Looks {
  readonly poses: TransformReader2D;
  nextRank(): number;
  add(quad: Quad): void;
  drop(quad: Quad): void;
  /** `quad` changed. A new `order` puts it in the mesh of that order. */
  change(quad: Quad, order: number): void;
}

const FIRST_ROOM = 64;
const NO_CUT = [0, 0, 0, 0] as const;

/** Colours are mixed as CSS mixes them: no change to linear light, before or after. */
export function lookMaterial(
  body: string,
  uniforms: Record<string, IUniform> = {},
): ShaderMaterial {
  const picture = "map" in uniforms;
  // With antialias, `centroid` reads a pixel of the edge inside of the rectangle: outside of it, a
  // picture starts again. A box keeps the centre, where the edge of its ellipse is measured.
  const varyings = `varying vec4 vTone; ${picture ? "centroid " : ""}varying vec3 vSpot; varying vec4 vCut;`;
  return new ShaderMaterial({
    vertexShader: `attribute vec4 tone; attribute vec3 spot; attribute vec4 cut; ${varyings}
void main() { vTone = tone; vSpot = spot; vCut = cut; gl_Position = projectionMatrix * modelViewMatrix * vec4(position.xy, 0., 1.); }`,
    fragmentShader: `${varyings}\n${body}`,
    uniforms,
    premultipliedAlpha: picture,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    side: DoubleSide,
  });
}

/** `spot` goes from -1 to 1 in the box. Its flag is 1 for an ellipse, whose edge is one pixel soft. */
const BOX = `void main() { float d = length(vSpot.xy); float inside = clamp(.5 + (1. - d) / max(fwidth(d), 1e-6), 0., 1.);
gl_FragColor = vec4(vTone.rgb, vTone.a * mix(1., inside, vSpot.z)); }`;

const buffer = (room: number, size: number): BufferAttribute =>
  new BufferAttribute(new Float32Array(room * 4 * size), size).setUsage(DynamicDrawUsage);

/** Give the mesh of `batch` buffers for `room` quads. */
function grow(batch: Batch, room: number): void {
  const { geometry } = batch.mesh;
  // Frees the buffers of the old attributes: three.js loses them once they are replaced.
  geometry.dispose();
  batch.room = room;
  batch.stale = true;
  geometry.setAttribute("position", (batch.place = buffer(room, 2)));
  geometry.setAttribute("tone", (batch.tone = buffer(room, 4)));
  geometry.setAttribute("spot", (batch.spot = buffer(room, 3)));
  geometry.setAttribute("cut", (batch.cut = buffer(room, 4)));
  const index = new Uint32Array(room * 6);
  for (let i = 0; i < room; i += 1) {
    const v = i * 4;
    index.set([v, v + 2, v + 1, v + 1, v + 2, v + 3], i * 6);
  }
  geometry.setIndex(new BufferAttribute(index, 1));
}

/** Upload the first `quads` quads of `attribute`. */
function upload(attribute: BufferAttribute, quads: number): void {
  attribute.clearUpdateRanges();
  attribute.addUpdateRange(0, quads * 4 * attribute.itemSize);
  attribute.needsUpdate = true;
}

/** One material for each run of quads of one file. The quads that are not drawn do not end a run. */
function dress({ mesh, quads, hard, vectors }: Batch, plain: ShaderMaterial): void {
  mesh.geometry.clearGroups();
  mesh.material = [];
  hard.length = 0;
  vectors.length = 0;
  let from = 0;
  const close = (to: number): void =>
    mesh.geometry.addGroup(from * 6, (to - from) * 6, mesh.material.length - 1);
  for (const [index, { shown, paint }] of quads.entries()) {
    const material = paint.picture ?? plain;
    if (shown && paint.picture !== undefined && paint.spot[4] === 1) hard.push(index * 4);
    if (shown && paint.vector !== undefined) vectors.push(index * 4);
    if (!shown || material === mesh.material.at(-1)) continue;
    if (mesh.material.length > 0) close(index);
    from = index;
    mesh.material.push(material);
  }
  if (mesh.material.length > 0) close(quads.length);
}

/** Write the four corners of each quad at the drawn pose of its actor. */
function write(batch: Batch, poses: TransformReader2D, at: TransformSample2D): void {
  const { quads } = batch;
  if (quads.length > batch.room) grow(batch, Math.max(FIRST_ROOM, quads.length * 2));
  const { place, tone, spot, cut } = batch;
  let v = 0;
  for (const quad of quads) {
    const [x0, y0, x1, y1] = quad.sides;
    let seen = quad.shown;
    if (seen && !poses.read(quad.ref, at)) {
      // A pose will come: wait for it. An actor with no transform stands at (0, 0).
      seen = !poses.has(quad.entity);
      at.x = at.y = at.rotation = 0;
      at.scaleX = at.scaleY = 1;
    }
    const cos = Math.cos(at.rotation);
    const sin = Math.sin(at.rotation);
    for (let corner = 0; corner < 4; corner += 1, v += 1) {
      const x = (corner & 1 ? x1 : x0) * at.scaleX;
      const y = (corner & 2 ? y1 : y0) * at.scaleY;
      // Four corners at one place draw nothing.
      place.setXY(v, seen ? at.x + x * cos - y * sin : 0, seen ? at.y + x * sin + y * cos : 0);
      if (!batch.stale) continue;
      // By index: a spread here makes a frame with one `set` a third longer.
      const { tone: rgba, spot: side, cut: part = NO_CUT } = quad.paint;
      tone.setXYZW(v, rgba[0], rgba[1], rgba[2], rgba[3]);
      spot.setXYZ(v, side[corner & 1 ? 2 : 0], side[corner & 2 ? 3 : 1], side[4]);
      cut.setXYZW(v, part[0], part[1], part[2], part[3]);
    }
  }
  batch.whole.length = 0;
  batch.mesh.geometry.setDrawRange(0, quads.length * 6);
  upload(place, quads.length);
  if (batch.stale) {
    upload(tone, quads.length);
    upload(spot, quads.length);
    upload(cut, quads.length);
  }
  batch.stale = false;
}

/** Upload the four corners of the quad whose first corner is `v`, and no other. */
function uploadQuad(attribute: BufferAttribute, v: number): void {
  attribute.addUpdateRange(v * attribute.itemSize, 4 * attribute.itemSize);
  attribute.needsUpdate = true;
}

/** Give back to the pictures that the last view cut all that it took. */
function makeWhole({ cuts, whole, place, spot, quads }: Batch): void {
  for (const [index, v] of cuts.entries()) {
    const side = quads[v / 4]?.paint.spot;
    if (side === undefined) continue;
    for (let corner = 0; corner < 4; corner += 1)
      spot.setXY(v + corner, side[corner & 1 ? 2 : 0], side[corner & 2 ? 3 : 1]);
    uploadQuad(spot, v);
    // Empty after `write`. Not when one update of the scene is for two views.
    if (whole.length === 0) continue;
    place.set(whole.slice(index * 8, index * 8 + 8), v * 2);
    uploadQuad(place, v);
  }
  cuts.length = 0;
  whole.length = 0;
}

/** Cut the pictures of `batch` that are `large` in the view that `aim` took. */
function cutToView({ hard, cuts, whole, place, spot }: Batch, large: number): void {
  for (const v of hard) {
    if (diagonalOf(place, v) < large) continue;
    for (let i = v * 2; i < v * 2 + 8; i += 1) whole.push(place.array[i] ?? 0);
    if (!trim(place, spot, v)) {
      whole.length -= 8;
      continue;
    }
    cuts.push(v);
    uploadQuad(place, v);
    uploadQuad(spot, v);
  }
}

function createLooks(service: ThreeRendererService, poses: TransformReader2D): Looks {
  const batches = new Map<number, Batch>();
  /** The batches of the orders that nobody uses now: the next order takes one, with its buffers. */
  const spare: Batch[] = [];
  const plain = lookMaterial(BOX);
  const at: TransformSample2D = { x: 0, y: 0, rotation: 0, scaleX: 1, scaleY: 1 };
  /** Holds the meshes. In the scene only while there is a look. */
  const root = new Object3D();
  // three.js calls it on every object of the scene before it draws a view.
  root.updateMatrixWorld = () => {
    for (const batch of batches.values()) {
      if (batch.stale) dress(batch, plain);
      write(batch, poses, at);
    }
  };
  /** The last drawing of the scene was not the one of a view of gwen. */
  let foreign = false;
  // three.js gives the camera to a LOD, after `updateMatrixWorld` and before it reads the buffers.
  const update = (camera: Camera): void => {
    // A game can draw the scene itself in the middle of a view, which goes on with these buffers: all of
    // each picture is right for both.
    const due = camera instanceof ViewCamera && camera.due;
    if (due) camera.due = false;
    // Another renderer of the game can have missed what the last one sent: three.js forgets it.
    const all = foreign || !due;
    foreign = !due;
    let large: number | undefined;
    for (const batch of batches.values()) {
      if (due && camera.turn.free) {
        for (const v of batch.vectors) batch.quads[v / 4]?.paint.vector?.see(batch, v, camera);
      }
      if (batch.cuts.length + batch.hard.length === 0) continue;
      makeWhole(batch);
      if (due) cutToView(batch, (large ??= aim(camera)));
      if (!all) continue;
      upload(batch.place, batch.quads.length);
      upload(batch.spot, batch.quads.length);
    }
  };
  Object.assign(root, { isLOD: true, autoUpdate: true, update });
  let ranks = 0;

  const makeBatch = (): Batch => {
    const mesh = new Mesh<BufferGeometry, ShaderMaterial[]>(new BufferGeometry(), []);
    mesh.frustumCulled = false;
    // three.js sorts by its centre. Without one it reads every corner, in three dimensions.
    mesh.geometry.boundingSphere = new Sphere();
    // Not an object of the game: a `Raycaster` does not hit it.
    mesh.raycast = () => {};
    const none = buffer(0, 2);
    return {
      mesh,
      quads: [],
      place: none,
      tone: none,
      spot: none,
      cut: none,
      room: 0,
      stale: true,
      hard: [],
      vectors: [],
      cuts: [],
      whole: [],
    };
  };
  const batchOf = (order: number): Batch => {
    const found = batches.get(order);
    if (found !== undefined) return found;
    const batch = spare.pop() ?? makeBatch();
    batch.mesh.renderOrder = order;
    batches.set(order, batch);
    root.add(batch.mesh);
    if (root.parent === null) service.scene.add(root);
    return batch;
  };
  const add = (quad: Quad): void => {
    const batch = batchOf(quad.order);
    const { quads } = batch;
    let index = quads.length;
    while (index > 0 && (quads[index - 1]?.rank ?? 0) > quad.rank) index -= 1;
    quads.splice(index, 0, quad);
    batch.stale = true;
  };
  const leave = (quad: Quad): void => {
    const batch = batches.get(quad.order);
    const index = batch?.quads.indexOf(quad) ?? -1;
    if (batch === undefined || index < 0) return;
    batch.quads.splice(index, 1);
    batch.stale = true;
    if (batch.quads.length > 0) return;
    batches.delete(quad.order);
    root.remove(batch.mesh);
    spare.push(batch);
  };
  return {
    poses,
    nextRank: () => (ranks += 1),
    add,
    drop(quad) {
      leave(quad);
      if (batches.size > 0) return;
      service.scene.remove(root);
      for (const batch of spare.splice(0)) batch.mesh.geometry.dispose();
    },
    change(quad, order) {
      const batch = batches.get(quad.order);
      if (batch !== undefined) batch.stale = true;
      if (order === quad.order) return;
      leave(quad);
      quad.order = order;
      add(quad);
    },
  };
}

const looks = /* @__PURE__ */ new WeakMap<ThreeRendererService, Looks>();

/** The looks of `service`, made with the first one. From then on it draws with no camera too. */
export function looksOf(
  engine: Pick<GwenPluginEngine, "tryInject">,
  service: ThreeRendererService,
  poses: TransformReader2D,
  viewports: ViewportStore,
  screen: ScreenInfoStore,
): Looks {
  const found = looks.get(service);
  if (found !== undefined) return found;
  const made = createLooks(service, poses);
  drawWithoutCamera(engine, service, viewports, screen);
  looks.set(service, made);
  return made;
}
