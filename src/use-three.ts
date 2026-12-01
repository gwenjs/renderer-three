import { onCleanup } from "@gwenjs/core";
import { useEntityId } from "@gwenjs/core/actor";
import { useService } from "@gwenjs/core/system";
import { GwenContextError, GwenContextErrorCodes } from "@gwenjs/kit";
import type { EntityId } from "@gwenjs/schema";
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
 * The object follows the pose of the actor's entity (`transform2d`) or the callback.
 * The default `"transform3d"` does not move the object yet.
 */
export function useThree(options: ThreeActorOptions = {}): ThreeActorHandle {
  const entity = currentEntity();
  const handle = useService("renderer:three").bind(entity, options.pose);
  onCleanup(() => handle.detach());
  return handle;
}
