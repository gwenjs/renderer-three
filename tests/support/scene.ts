import { Quaternion, Vector3 } from "three";
import type { Object3D, Scene } from "three";

/** The world pose of an object as plain arrays: position, quaternion (x, y, z, w) and scale. */
export interface WorldPose {
  readonly position: number[];
  readonly quaternion: number[];
  readonly scale: number[];
}

/**
 * Decompose the world matrix of `object`. The stub GPU renderer never calls `updateMatrixWorld`,
 * so the matrices of the object and of every parent are refreshed here first.
 */
export function worldPose(object: Object3D): WorldPose {
  object.updateWorldMatrix(true, false);
  const position = new Vector3();
  const quaternion = new Quaternion();
  const scale = new Vector3();
  object.matrixWorld.decompose(position, quaternion, scale);
  return {
    position: position.toArray(),
    quaternion: quaternion.toArray(),
    scale: scale.toArray(),
  };
}

/** Whether `object` is somewhere under `scene`, at any depth. */
export function inScene(scene: Scene, object: Object3D): boolean {
  return scene.getObjectById(object.id) !== undefined;
}

/** How many times `object` appears under `scene`, at any depth. */
export function countInScene(scene: Scene, object: Object3D): number {
  let count = 0;
  scene.traverse((child) => {
    if (child === object) count += 1;
  });
  return count;
}

/** Counts the `dispose` events of the resources it watches. */
export interface Disposals {
  readonly count: number;
  watch<T extends { addEventListener(type: "dispose", listener: () => void): void }>(target: T): T;
}

export function disposals(): Disposals {
  let count = 0;
  return {
    get count() {
      return count;
    },
    watch(target) {
      target.addEventListener("dispose", () => {
        count += 1;
      });
      return target;
    },
  };
}
