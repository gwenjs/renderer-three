import { defineActor, definePrefab, useActor, useTransform } from "@gwenjs/core/actor";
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
