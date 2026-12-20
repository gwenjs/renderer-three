import { onCleanup } from "#gwen/core";
import { useEntityId } from "#gwen/actor";
import { useService } from "#gwen/system";
import { GwenContextError, GwenContextErrorCodes, getCurrentScope } from "@gwenjs/kit";
import type { EntityId } from "@gwenjs/schema";
import type { Object3D } from "three";
import type { ThreeActorHandle, ThreeActorOptions } from "./types.js";

/** The entity of the actor being set up, or a context error that names `useThree`. */
function currentEntity(): EntityId {
  try {
    return useEntityId();
  } catch (cause) {
    throw new GwenContextError(GwenContextErrorCodes.OUTSIDE_ACTOR_CONTEXT, "useThree", {
      hint: __GWEN_DEV__
        ? "Call useThree() synchronously inside defineActor(…, () => { … })."
        : undefined,
      cause,
    });
  }
}

/**
 * Bind the actor being set up to one three.js object. Call it synchronously in a `defineActor` factory.
 * The pose of the actor's entity (`transform3d` by default, or `transform2d`) or the callback places
 * a group that holds the object: the object keeps its own local transform as an offset from the pose.
 */
export function useThree<T extends Object3D = Object3D>(
  options: ThreeActorOptions<T> = {},
): ThreeActorHandle<T> {
  const entity = currentEntity();
  const handle = useService("renderer:three").bind<T>(entity, options.pose);
  if (typeof __GWEN_SCENE_KEEPALIVE__ !== "undefined" ? __GWEN_SCENE_KEEPALIVE__ : true) {
    // Core dormancy alone still draws a sleeping `keepAlive` scene: hide the group that holds the object.
    getCurrentScope()?.onStateChange((state) => {
      const group = handle.object?.parent;
      if (group) group.visible = state !== "asleep";
    });
  }
  onCleanup(() => (options.dispose === false ? handle.detach() : handle.dispose()));
  return handle;
}
