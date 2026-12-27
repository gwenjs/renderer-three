import type {
  EntityId,
  GwenEngineTime,
  TransformReader2D,
  TransformReader3D,
  TransformRef2D,
  TransformRef3D,
  TransformSample2D,
  TransformSample3D,
} from "@gwenjs/schema";
import { Group } from "three";
import type { Object3D, Scene } from "three";
import type { ResourceCounts } from "./dispose.js";
import { GwenRendererThreeError, RendererThreeErrorCodes } from "./errors.js";
import type { ThreeActorHandle, ThreeActorOptions } from "./types.js";

/** The pose readers of one engine, and its clock: no pose is committed while the simulation is paused. */
export interface PoseReaders {
  readonly time: Pick<GwenEngineTime, "simulationPaused">;
  readonly transform2d: TransformReader2D;
  readonly transform3d: TransformReader3D;
}

/** The bindings of one service: every state lives in this closure. */
export interface Bindings {
  bind<T extends Object3D = Object3D>(
    entity: EntityId,
    pose?: ThreeActorOptions<T>["pose"],
  ): ThreeActorHandle<T>;
  /** Write the pose of every attached object. */
  write(): void;
  /** Put the holders that wait for a pose back in the scene, so a walk of the scene finds them. */
  showAll(): void;
  /** Detach every attached object, drop its use counts and release its ref. The caller disposes. */
  clear(): void;
}

/**
 * A pose callback as a binding stores it. Method syntax keeps the `object` parameter bivariant, so a
 * `(anchor, mesh: Mesh)` callback fits the bindings of every object type held as an `Object3D`.
 */
type PoseCallback<T extends Object3D> = {
  place(anchor: Object3D, object: T): void;
}["place"];

interface Attached<T extends Object3D> {
  readonly object: T;
  /** The group of the scene that carries the pose; `object` is its only child. */
  readonly holder: Group;
}

interface Binding<T extends Object3D = Object3D> {
  readonly entity: EntityId;
  readonly pose: "transform3d" | "transform2d" | PoseCallback<T>;
  ref2d: TransformRef2D | undefined;
  ref3d: TransformRef3D | undefined;
  attached: Attached<T> | null;
}

interface Owner {
  readonly binding: Binding;
  readonly holder: Group;
  /** True from the first pose written on `holder`. */
  placed: boolean;
}

export function createBindings(
  scene: Scene,
  readers: PoseReaders,
  counts: ResourceCounts,
): Bindings {
  /** The attached objects, in attach order, with the binding that owns each. */
  const owners = new Map<Object3D, Owner>();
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
  const drop = (binding: Binding, dispose = false): void => {
    if (binding.attached === null) return;
    const { object, holder } = binding.attached;
    holder.remove(object);
    scene.remove(holder);
    owners.delete(object);
    binding.attached = null;
    counts.release(object, dispose);
  };

  // Out of the scene, not `visible = false`: `useThree` writes `visible` when a scene sleeps or
  // wakes, and a pose can come in the sleep.
  const show = (holder: Group, shown: boolean): void => {
    if (shown === (holder.parent !== null)) return;
    if (shown) scene.add(holder);
    else scene.remove(holder);
  };
  /**
   * `read` is false. The object waits when its pose will come: `has` is false for an entity with no
   * node. In a hold the wait has no end in sight, so the object is drawn, not placed.
   */
  const wait = (owner: Owner, reader: TransformReader2D | TransformReader3D): void => {
    show(owner.holder, readers.time.simulationPaused || !reader.has(owner.binding.entity));
  };
  const place = (owner: Owner): void => {
    owner.placed = true;
    show(owner.holder, true);
  };

  return {
    bind<T extends Object3D>(entity: EntityId, pose: ThreeActorOptions<T>["pose"] = "transform3d") {
      const binding: Binding<T> = {
        entity,
        pose,
        ref2d: undefined,
        ref3d: undefined,
        attached: null,
      };
      track(binding);
      return {
        attach(object: T) {
          const owner = owners.get(object);
          if (owner?.binding === binding) return;
          if (owner !== undefined) {
            throw new GwenRendererThreeError(
              RendererThreeErrorCodes.OBJECT_ALREADY_ATTACHED,
              `This Object3D is already attached to entity ${owner.binding.entity}.`,
              { composable: "ThreeActorHandle.attach" },
            );
          }
          drop(binding);
          track(binding);
          const holder = new Group();
          holder.add(object);
          scene.add(holder);
          counts.retain(object);
          owners.set(object, { binding, holder, placed: false });
          binding.attached = { object, holder };
        },
        detach() {
          drop(binding);
          release(binding);
        },
        dispose() {
          drop(binding, true);
          release(binding);
        },
        get object() {
          return binding.attached === null ? null : binding.attached.object;
        },
      };
    },
    write() {
      for (const [object, owner] of owners) {
        const { holder } = owner;
        const { pose, ref2d, ref3d } = owner.binding;
        if (typeof pose === "function") {
          pose(holder, object);
        } else if (pose === "transform2d" && ref2d !== undefined) {
          if (!readers.transform2d.read(ref2d, sample)) {
            if (!owner.placed) wait(owner, readers.transform2d);
            continue;
          }
          holder.position.set(sample.x, sample.y, 0);
          holder.rotation.set(0, 0, sample.rotation);
          holder.scale.set(sample.scaleX, sample.scaleY, 1);
          if (!owner.placed) place(owner);
        } else if (pose === "transform3d" && ref3d !== undefined) {
          if (!readers.transform3d.read(ref3d, sample3d)) {
            if (!owner.placed) wait(owner, readers.transform3d);
            continue;
          }
          holder.position.set(sample3d.x, sample3d.y, sample3d.z);
          holder.quaternion.set(sample3d.qx, sample3d.qy, sample3d.qz, sample3d.qw);
          holder.scale.set(sample3d.scaleX, sample3d.scaleY, sample3d.scaleZ);
          if (!owner.placed) place(owner);
        }
      }
    },
    showAll() {
      for (const { holder } of owners.values()) show(holder, true);
    },
    clear() {
      for (const { binding } of owners.values()) {
        drop(binding);
        release(binding);
      }
    },
  };
}
