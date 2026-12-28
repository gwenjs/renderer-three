import type {
  EntityId,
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
import { drawWithoutCamera } from "./flat-views.js";
import type { ThreeRendererService } from "./types.js";

/** What a look puts in its rectangle. */
export interface Paint {
  /** Width and height, in world units. */
  readonly size: readonly [w: number, h: number];
  /** Red, green, blue and opacity, from 0 to 1. */
  readonly tone: readonly [r: number, g: number, b: number, a: number];
  /** What the shader reads at the left, the top, the right and the bottom, then a flag of the look. */
  readonly spot: readonly [x0: number, y0: number, x1: number, y1: number, flag: number];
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

/** The looks of one order: one mesh, so one draw call. */
interface Batch {
  readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  /** From back to front. */
  readonly quads: Quad[];
  place: BufferAttribute;
  tone: BufferAttribute;
  spot: BufferAttribute;
  /** How many quads the buffers hold. */
  room: number;
  /** A quad came, left or changed: its colour and its shape are written again. */
  stale: boolean;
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

/** Colours are mixed as CSS mixes them: no change to linear light, before or after. */
function createMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    vertexShader: `attribute vec4 tone; attribute vec3 spot; varying vec4 vTone; varying vec3 vSpot;
void main() { vTone = tone; vSpot = spot; gl_Position = projectionMatrix * modelViewMatrix * vec4(position.xy, 0., 1.); }`,
    // `spot` goes from -1 to 1 in the box. Its flag is 1 for an ellipse, whose edge is one pixel soft.
    fragmentShader: `varying vec4 vTone; varying vec3 vSpot;
void main() { float d = length(vSpot.xy); float inside = clamp(.5 + (1. - d) / max(fwidth(d), 1e-6), 0., 1.);
gl_FragColor = vec4(vTone.rgb, vTone.a * mix(1., inside, vSpot.z)); }`,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    side: DoubleSide,
  });
}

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

/** Write the four corners of each quad at the drawn pose of its actor. */
function write(batch: Batch, poses: TransformReader2D, at: TransformSample2D): void {
  const { quads } = batch;
  if (quads.length > batch.room) grow(batch, Math.max(FIRST_ROOM, quads.length * 2));
  const { place, tone, spot } = batch;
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
      const { tone: rgba, spot: side } = quad.paint;
      tone.setXYZW(v, rgba[0], rgba[1], rgba[2], rgba[3]);
      spot.setXYZ(v, side[corner & 1 ? 2 : 0], side[corner & 2 ? 3 : 1], side[4]);
    }
  }
  batch.mesh.geometry.setDrawRange(0, quads.length * 6);
  upload(place, quads.length);
  if (batch.stale) {
    upload(tone, quads.length);
    upload(spot, quads.length);
  }
  batch.stale = false;
}

function createLooks(service: ThreeRendererService, poses: TransformReader2D): Looks {
  const batches = new Map<number, Batch>();
  /** The batches of the orders that nobody uses now: the next order takes one, with its buffers. */
  const spare: Batch[] = [];
  const material = createMaterial();
  const at: TransformSample2D = { x: 0, y: 0, rotation: 0, scaleX: 1, scaleY: 1 };
  /** Holds the meshes. In the scene only while there is a look. */
  const root = new Object3D();
  // three.js calls it on every object of the scene before it draws a view.
  root.updateMatrixWorld = () => {
    for (const batch of batches.values()) write(batch, poses, at);
  };
  let ranks = 0;

  const makeBatch = (): Batch => {
    const mesh = new Mesh(new BufferGeometry(), material);
    mesh.frustumCulled = false;
    // three.js sorts by its centre. Without one it reads every corner, in three dimensions.
    mesh.geometry.boundingSphere = new Sphere();
    // Not an object of the game: a `Raycaster` does not hit it.
    mesh.raycast = () => {};
    const none = buffer(0, 2);
    return { mesh, quads: [], place: none, tone: none, spot: none, room: 0, stale: true };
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
  service: ThreeRendererService,
  poses: TransformReader2D,
  viewports: ViewportStore,
  screen: ScreenInfoStore,
): Looks {
  const found = looks.get(service);
  if (found !== undefined) return found;
  const made = createLooks(service, poses);
  drawWithoutCamera(service, viewports, screen);
  looks.set(service, made);
  return made;
}
