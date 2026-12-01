import type { Object3D } from "three";

interface Disposable {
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
 * Dispose every geometry, material and material texture under `root`, each one once.
 * A texture is released only when it sits on a material property such as `map`; uniform textures and `scene.background` or `scene.environment` are not.
 */
export function disposeSceneResources(root: Object3D): void {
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
  for (const item of owned) item.dispose();
}
