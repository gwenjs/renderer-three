import { useService } from "#gwen/system";
import { GwenContextError, GwenContextErrorCodes, getCurrentScope } from "@gwenjs/kit";
import type { Object3D } from "three";
import type { ThreeObjectHandle, ThreeObjectOptions } from "./types.js";

/**
 * Put one three.js object (a light, a static mesh, a helper) in the scene for the life of the current
 * scope: a scene factory, `onEnter`, an actor or a system. When that scope ends the object leaves the
 * scene and its resources are disposed. While the scope sleeps (`keepAlive` scene) it is out of the scene.
 * Opt-in: nothing of it is reachable from the plugin, so a game that never imports it carries none of it.
 */
export function useThreeObject<T extends Object3D>(
  object: T,
  options: ThreeObjectOptions = {},
): ThreeObjectHandle<T> {
  const scope = getCurrentScope();
  // Before the object is added: outside a scope nothing would ever take it out.
  if (scope === null) {
    throw new GwenContextError(GwenContextErrorCodes.OUTSIDE_CLEANUP_CONTEXT, "useThreeObject", {
      hint: __GWEN_DEV__
        ? "Call useThreeObject() synchronously in a scene factory, onEnter, an actor or a system."
        : undefined,
    });
  }
  const { scene, resources } = useService("renderer:three");
  let live = true;
  const take = (dispose: boolean): void => {
    if (!live) return;
    live = false;
    scene.remove(object);
    resources.release(object, dispose);
  };
  scope.onCleanup(() => take(options.dispose !== false));
  scene.add(object);
  resources.retain(object);
  if (typeof __GWEN_SCENE_KEEPALIVE__ !== "undefined" ? __GWEN_SCENE_KEEPALIVE__ : true) {
    scope.onStateChange((state, previous) => {
      if (!live) return;
      if (state === "asleep") scene.remove(object);
      else if (previous === "asleep") scene.add(object);
    });
  }
  return { object, remove: () => take(false), dispose: () => take(true) };
}
