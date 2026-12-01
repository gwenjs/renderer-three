import type {
  EntityId,
  TransformReader2D,
  TransformReader3D,
  TransformRef2D,
  TransformRef3D,
  TransformSample2D,
  TransformSample3D,
} from "@gwenjs/schema";
import type { Object3D, Scene } from "three";
import { GwenRendererThreeError, RendererThreeErrorCodes } from "./errors.js";
import type { ThreeActorHandle, ThreeActorOptions } from "./types.js";

/** The pose readers of one engine. */
export interface PoseReaders {
  readonly transform2d: TransformReader2D;
  readonly transform3d: TransformReader3D;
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
  ref2d: TransformRef2D | undefined;
  ref3d: TransformRef3D | undefined;
  object: Object3D | null;
}

export function createBindings(scene: Scene, readers: PoseReaders): Bindings {
  /** The attached objects, in attach order, with the binding that owns each. */
  const owners = new Map<Object3D, Binding>();
  const sample: TransformSample2D = { x: 0, y: 0, rotation: 0, scaleX: 1, scaleY: 1 };

  const sample3d: TransformSample3D = {
    x: 0,
    y: 0,
    z: 0,
    qx: 0,
    qy: 0,
    qz: 0,
    qw: 1,
    scaleX: 1,
    scaleY: 1,
    scaleZ: 1,
  };

  const track = (binding: Binding): void => {
    if (binding.pose === "transform2d") binding.ref2d ??= readers.transform2d.track(binding.entity);
    else if (binding.pose === "transform3d") {
      binding.ref3d ??= readers.transform3d.track(binding.entity);
    }
  };
  const release = (binding: Binding): void => {
    if (binding.ref2d !== undefined) readers.transform2d.release(binding.ref2d);
    if (binding.ref3d !== undefined) readers.transform3d.release(binding.ref3d);
    binding.ref2d = undefined;
    binding.ref3d = undefined;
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
      const binding: Binding = { entity, pose, ref2d: undefined, ref3d: undefined, object: null };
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
      for (const [object, { pose, ref2d, ref3d }] of owners) {
        if (typeof pose === "function") {
          pose(object);
        } else if (pose === "transform2d" && ref2d !== undefined) {
          if (!readers.transform2d.read(ref2d, sample)) continue;
          object.position.set(sample.x, sample.y, 0);
          object.rotation.set(0, 0, sample.rotation);
          object.scale.set(sample.scaleX, sample.scaleY, 1);
        } else if (pose === "transform3d" && ref3d !== undefined) {
          if (!readers.transform3d.read(ref3d, sample3d)) continue;
          object.position.set(sample3d.x, sample3d.y, sample3d.z);
          object.quaternion.set(sample3d.qx, sample3d.qy, sample3d.qz, sample3d.qw);
          object.scale.set(sample3d.scaleX, sample3d.scaleY, sample3d.scaleZ);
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
