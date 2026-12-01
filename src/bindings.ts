import type {
  EntityId,
  TransformReader2D,
  TransformRef2D,
  TransformSample2D,
} from "@gwenjs/schema";
import type { Object3D, Scene } from "three";
import { GwenRendererThreeError, RendererThreeErrorCodes } from "./errors.js";
import type { ThreeActorHandle, ThreeActorOptions } from "./types.js";

/** The pose readers of one engine. */
export interface PoseReaders {
  readonly transform2d: TransformReader2D;
}

/** The bindings of one service: every state lives in this closure. */
export interface Bindings {
  bind(entity: EntityId, pose?: ThreeActorOptions["pose"]): ThreeActorHandle;
  /** Write the pose of every attached object. */
  write(): void;
  /** Detach every attached object and release its ref. */
  clear(): void;
}

interface Binding {
  readonly entity: EntityId;
  readonly pose: NonNullable<ThreeActorOptions["pose"]>;
  ref: TransformRef2D | undefined;
  object: Object3D | null;
}

export function createBindings(scene: Scene, readers: PoseReaders): Bindings {
  /** The attached objects, in attach order, with the binding that owns each. */
  const owners = new Map<Object3D, Binding>();
  const sample: TransformSample2D = { x: 0, y: 0, rotation: 0, scaleX: 1, scaleY: 1 };

  const track = (binding: Binding): void => {
    if (binding.pose === "transform2d") binding.ref ??= readers.transform2d.track(binding.entity);
  };
  const release = (binding: Binding): void => {
    if (binding.ref === undefined) return;
    readers.transform2d.release(binding.ref);
    binding.ref = undefined;
  };
  const drop = (binding: Binding): void => {
    const { object } = binding;
    if (object === null) return;
    scene.remove(object);
    owners.delete(object);
    binding.object = null;
  };

  return {
    bind(entity, pose = "transform3d") {
      const binding: Binding = { entity, pose, ref: undefined, object: null };
      track(binding);
      return {
        attach(object) {
          const owner = owners.get(object);
          if (owner === binding) return;
          if (owner !== undefined) {
            throw new GwenRendererThreeError(
              RendererThreeErrorCodes.OBJECT_ALREADY_ATTACHED,
              `This Object3D is already attached to entity ${owner.entity}.`,
              { composable: "ThreeActorHandle.attach" },
            );
          }
          drop(binding);
          track(binding);
          scene.add(object);
          owners.set(object, binding);
          binding.object = object;
        },
        detach() {
          drop(binding);
          release(binding);
        },
        get object() {
          return binding.object;
        },
      };
    },
    write() {
      for (const [object, { pose, ref }] of owners) {
        if (typeof pose === "function") {
          pose(object);
        } else if (pose === "transform2d" && ref !== undefined) {
          if (!readers.transform2d.read(ref, sample)) continue;
          object.position.set(sample.x, sample.y, 0);
          object.rotation.set(0, 0, sample.rotation);
          object.scale.set(sample.scaleX, sample.scaleY, 1);
        }
      }
    },
    clear() {
      for (const binding of new Set(owners.values())) {
        drop(binding);
        release(binding);
      }
    },
  };
}
