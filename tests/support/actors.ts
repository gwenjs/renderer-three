import {
  defineActor,
  definePrefab,
  useActor,
  useTransform,
  useTransform3D,
} from "@gwenjs/core/actor";
import { onUpdate } from "@gwenjs/core/system";
import type { EntityId } from "@gwenjs/schema";
import type { Object3D } from "three";
import { useThree } from "../../src/index.js";
import type { ThreeActorHandle, ThreeActorOptions, ThreeRendererOptions } from "../../src/index.js";
import type { Session } from "./host.js";

/** What a test spawns: the pose source, the object to attach and whether the actor moves. */
export interface MoverProps {
  readonly options?: ThreeActorOptions;
  readonly object?: Object3D;
  /** Translate by +1 on x at every update. */
  readonly drift?: boolean;
}

/** What a test spawns with a 3D node: the pose source, the object and the motion of the node. */
export interface Mover3DProps {
  readonly options?: ThreeActorOptions;
  readonly object?: Object3D;
  /** Move the node by +1 on x at every update (position only). */
  readonly drift?: boolean;
  /** Turn the node to a quarter turn about Z at the first update. */
  readonly quarterTurn?: boolean;
}

/** The public API of the test actor with a 3D node. */
export interface Mover3D {
  readonly three: ThreeActorHandle;
  readonly transform: ReturnType<typeof useTransform3D>;
}

/** One spawned mover with a 3D node. */
export interface Spawned3D {
  readonly id: EntityId;
  readonly mover: Mover3D;
  despawn(): void;
}

/** The public API of the test actor. */
export interface Mover {
  readonly three: ThreeActorHandle;
  readonly transform: ReturnType<typeof useTransform>;
}

/** One spawned mover. */
export interface Spawned {
  readonly id: EntityId;
  readonly mover: Mover;
  despawn(): void;
}

const MoverActor = defineActor(
  "RendererThreeMover",
  definePrefab([]),
  (props: MoverProps): Mover => {
    const transform = useTransform();
    const three = useThree(props.options);
    if (props.object !== undefined) three.attach(props.object);
    if (props.drift === true) onUpdate(() => transform.translate(1, 0));
    return { three, transform };
  },
);

const QUARTER = Math.SQRT1_2;

/** An actor with a 3D node (`useTransform3D`) bound to one three.js object. */
const Mover3DActor = defineActor(
  "RendererThreeMover3D",
  definePrefab([]),
  (props: Mover3DProps): Mover3D => {
    const transform = useTransform3D();
    const three = useThree(props.options);
    if (props.object !== undefined) three.attach(props.object);
    let x = 0;
    let turned = false;
    onUpdate(() => {
      if (props.drift === true) {
        x += 1;
        transform.setPosition(x, 0, 0);
      }
      if (props.quarterTurn === true && !turned) {
        turned = true;
        transform.setRotation(0, 0, QUARTER, QUARTER);
      }
    });
    return { three, transform };
  },
);

/** An actor with a handle and no transform node: `useTransform` is never called. */
const BareActor = defineActor("RendererThreeBare", definePrefab([]), (props: MoverProps) => {
  const three = useThree(props.options);
  if (props.object !== undefined) three.attach(props.object);
  return { three };
});

/** Install the test actors on the session engine. Call once per session. */
export async function installMover(session: Session): Promise<void> {
  await session.handle.engine.use(MoverActor.plugin);
  await session.handle.engine.use(BareActor.plugin);
  await session.handle.engine.use(Mover3DActor.plugin);
}

/** Spawn one actor with a 3D node. */
export function spawnMover3D(session: Session, props: Mover3DProps = {}): Spawned3D {
  return session.handle.engine.run(() => {
    const handle = useActor(Mover3DActor);
    const id = handle.spawn(props);
    const mover = handle.getAll().at(-1);
    if (mover === undefined) throw new Error("the 3D mover did not spawn");
    return { id, mover, despawn: () => handle.despawn(id) };
  });
}

/** Spawn one actor without a transform node. */
export function spawnBare(session: Session, props: MoverProps = {}): ThreeActorHandle {
  return session.handle.engine.run(() => {
    const handle = useActor(BareActor);
    handle.spawn(props);
    const bare = handle.getAll().at(-1);
    if (bare === undefined) throw new Error("the bare actor did not spawn");
    return bare.three;
  });
}

/** Spawn one mover inside the engine of `session`. */
export function spawnMover(session: Session, props: MoverProps = {}): Spawned {
  return session.handle.engine.run(() => {
    const handle = useActor(MoverActor);
    const id = handle.spawn(props);
    const mover = handle.getAll().at(-1);
    if (mover === undefined) throw new Error("the mover did not spawn");
    return { id, mover, despawn: () => handle.despawn(id) };
  });
}

/** Plugin options whose stub GPU renderer calls `probe` at every `render`, after recording it. */
export function probeRenders(session: Session, probe: () => void): ThreeRendererOptions {
  return {
    createRenderer: () => ({
      ...session.stub.renderer,
      render: (scene, camera) => {
        session.stub.renderer.render(scene, camera);
        probe();
      },
    }),
  };
}
