import type { BufferAttribute, Camera } from "three";
import { Matrix4, Vector3 } from "three";

/**
 * A graphics card rounds more where a large rectangle leaves the view: with hard pixels, some show the
 * next texel. So such a picture is cut to the view before it is drawn. The smallest picture with a wrong
 * pixel took 0.3 of the shorter side of the view, on Apple M4 Max (#75).
 */
const LARGE = 1 / 8;

/** What the camera sees of the plane of the actors: its four corners, one hundredth wider. */
const sight = /* @__PURE__ */ new Float64Array(8);
const near = /* @__PURE__ */ new Vector3();
const far = /* @__PURE__ */ new Vector3();
const back = /* @__PURE__ */ new Matrix4();

/**
 * Take the view of `camera` for the next calls of `trim`. Returns the square of the diagonal from which a
 * picture is large in it. Nothing is large with a perspective: it has no single size on the screen.
 */
export function aim({ projectionMatrix, matrixWorldInverse }: Camera): number {
  if (projectionMatrix.elements[15] !== 1) return Infinity;
  const { elements } = back.multiplyMatrices(projectionMatrix, matrixWorldInverse);
  // How much of half a side of the view one unit takes.
  const across = Math.hypot(elements[0], elements[4]);
  const down = Math.hypot(elements[1], elements[5]);
  const large = (2 * LARGE) / Math.max(across, down);
  back.invert();
  for (let corner = 0; corner < 4; corner += 1) {
    const [x, y] = [corner & 1 ? 1.01 : -1.01, corner & 2 ? 1.01 : -1.01];
    near.set(x, y, -1).applyMatrix4(back);
    far.set(x, y, 1).applyMatrix4(back);
    near.lerp(far, near.z / (near.z - far.z));
    sight[corner * 2] = near.x;
    sight[corner * 2 + 1] = near.y;
  }
  return large * large;
}

/** The square of the diagonal of the picture whose first corner is `v`. */
export function diagonalOf(place: BufferAttribute, v: number): number {
  const x = place.getX(v + 3) - place.getX(v);
  const y = place.getY(v + 3) - place.getY(v);
  return x * x + y * y;
}

/** Cut the picture whose first corner is `v` to the view. `false`: it stays as it is. */
export function trim(place: BufferAttribute, spot: BufferAttribute, v: number): boolean {
  const [x, y] = [place.getX(v), place.getY(v)];
  const [ax, ay] = [place.getX(v + 1) - x, place.getY(v + 1) - y];
  const [bx, by] = [place.getX(v + 2) - x, place.getY(v + 2) - y];
  const area = ax * by - ay * bx;
  // The part that is seen: from (0, 0), the first corner, to (1, 1).
  let [s0, t0, s1, t1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let corner = 0; corner < 8; corner += 2) {
    const [px, py] = [(sight[corner] ?? 0) - x, (sight[corner + 1] ?? 0) - y];
    const s = (px * by - py * bx) / area;
    const t = (ax * py - ay * px) / area;
    s0 = Math.min(s0, s);
    s1 = Math.max(s1, s);
    t0 = Math.min(t0, t);
    t1 = Math.max(t1, t);
  }
  // Out of the view. Or a view from the edge, where no number is right.
  if (!(s0 < 1 && t0 < 1 && s1 > 0 && t1 > 0)) return false;
  if (s0 <= 0 && t0 <= 0 && s1 >= 1 && t1 >= 1) return false;
  [s0, t0, s1, t1] = [Math.max(s0, 0), Math.max(t0, 0), Math.min(s1, 1), Math.min(t1, 1)];
  const [x0, y0] = [spot.getX(v), spot.getY(v)];
  const [dx, dy] = [spot.getX(v + 3) - x0, spot.getY(v + 3) - y0];
  for (let corner = 0; corner < 4; corner += 1) {
    const s = corner & 1 ? s1 : s0;
    const t = corner & 2 ? t1 : t0;
    place.setXY(v + corner, x + ax * s + bx * t, y + ay * s + by * t);
    spot.setXY(v + corner, x0 + dx * s, y0 + dy * t);
  }
  return true;
}
