import { Camera } from "three";

/** The camera of one view of gwen. A game can draw the scene with cameras of its own too. */
export class ViewCamera extends Camera {
  override matrixAutoUpdate = false;
  override matrixWorldAutoUpdate = false;
}
