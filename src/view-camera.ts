import { Camera, Matrix4 } from "three";

/** The camera of one view of gwen. A game can draw the scene with other cameras, or with a copy of it. */
export class ViewCamera extends Camera {
  override matrixAutoUpdate = false;
  override matrixWorldAutoUpdate = false;
  /** gwen is about to draw its view. The first drawing with this camera takes it back to `false`. */
  due = false;
  /** From the scene to the view, and the size of the view in pixels of the canvas. */
  readonly clip = new Matrix4();
  width = 0;
  height = 0;

  /**
   * `turn` is one for all the views of a renderer: `free` until an SVG grows in this picture of the game. A copy, which
   * three.js makes with no argument, makes none grow.
   */
  constructor(readonly turn: { free: boolean } = { free: false }) {
    super();
  }
}
