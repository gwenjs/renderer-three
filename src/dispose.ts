import type { Object3D } from "three";

export interface Disposable {
  dispose(): void;
}

function isDisposable(value: unknown): value is Disposable {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof Reflect.get(value, "dispose") === "function"
  );
}

function isTexture(value: unknown): boolean {
  return typeof value === "object" && value !== null && Reflect.get(value, "isTexture") === true;
}

/**
 * Dispose every geometry, material and material texture under `root`, each one once, except those that `isFree` names.
 * A texture is released only when it sits on a material property such as `map`; uniform textures and `scene.background` or `scene.environment` are not.
 */
export function disposeSceneResources(root: Object3D, isFree: (item: Disposable) => boolean): void {
  for (const item of collectResources(root)) if (!isFree(item)) item.dispose();
}

/** Every geometry, material and material texture under `root`, each one once. */
export function collectResources(root: Object3D): Set<Disposable> {
  const owned = new Set<Disposable>();
  root.traverse((object) => {
    const geometry: unknown = Reflect.get(object, "geometry");
    if (isDisposable(geometry)) owned.add(geometry);
    const material: unknown = Reflect.get(object, "material");
    for (const entry of Array.isArray(material) ? material : [material]) {
      if (!isDisposable(entry)) continue;
      owned.add(entry);
      for (const value of Object.values(entry)) {
        if (isTexture(value) && isDisposable(value)) owned.add(value);
      }
    }
  });
  return owned;
}

/**
 * Counts the users of each resource: an object retains its resources while it is in the scene.
 * A resource is disposed only when its last user releases it, so two actors can share one geometry.
 */
export interface ResourceCounts {
  retain(root: Object3D): void;
  /**
   * Drop one use of every resource under `root`. With `dispose`, free the ones nobody uses any more.
   * A resource that was never retained is left alone.
   */
  release(root: Object3D, dispose: boolean): void;
}

/** `onDispose` hears of each resource that `release` disposes. */
export function createResourceCounts(onDispose: (item: Disposable) => void): ResourceCounts {
  const uses = new Map<Disposable, number>();
  return {
    retain(root) {
      for (const item of collectResources(root)) uses.set(item, (uses.get(item) ?? 0) + 1);
    },
    release(root, dispose) {
      for (const item of collectResources(root)) {
        const used = uses.get(item);
        if (used === undefined) continue;
        if (used > 1) uses.set(item, used - 1);
        else {
          uses.delete(item);
          if (!dispose) continue;
          item.dispose();
          onDispose(item);
        }
      }
    },
  };
}
