import { Camera } from "three";

/** The camera of one view of gwen. A game can draw the scene with other cameras, or with a copy of it. */
export class ViewCamera extends Camera {
  override matrixAutoUpdate = false;
  override matrixWorldAutoUpdate = false;
  /** gwen is about to draw its view. The first drawing with this camera takes it back to `false`. */
  due = false;
}
