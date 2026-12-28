// @vitest-environment happy-dom
/** A new object is never drawn away from its actor (#23). Real engine, real WASM, the GPU is the only stub. */
import {
  defineActor,
  defineActorPool,
  useActor,
  useActorPool,
  useTransform,
  useTransform3D,
} from "#gwen/actor";
import { defineScene, onEnter, useScenes, useSystem } from "#gwen/scene";
import { defineSystem, onUpdate } from "#gwen/system";
import type { EntityId, SpawnPlace } from "@gwenjs/schema";
import { BoxGeometry, Mesh, MeshBasicMaterial, Object3D } from "three";
import { afterEach, describe, expect, it } from "vitest";
import { useThree } from "../src/index.js";
import type { ThreeActorHandle, ThreeActorOptions } from "../src/index.js";
import { probeRenders } from "./support/actors.js";
import { closeSessions, MAIN_CAMERA, openSession, startOn } from "./support/host.js";
import type { Session } from "./support/host.js";
import { disposals, worldPose } from "./support/scene.js";

afterEach(closeSessions);

const STEP = 1 / 60;
/** A picture too short for a fixed step: nothing is committed, so a new actor still has no pose. */
const NO_STEP = 1 / 6000;
const PLACE = "3,2,1";
const HIDDEN = "hidden";

interface ShotProps {
  readonly object: Object3D;
  readonly pose?: ThreeActorOptions["pose"];
  /** The node the factory adds, after `useThree`. @default "3d" */
  readonly node?: "3d" | "2d" | "none";
  readonly dispose?: boolean;
}

const handles = new Map<Object3D, ThreeActorHandle>();

const Shot = defineActor("FirstPoseShot", (props: ShotProps) => {
  const { object, node = "3d", pose = "transform3d", dispose = true } = props;
  const three = useThree({ pose, dispose });
  three.attach(object);
  handles.set(object, three);
  if (node === "3d") useTransform3D();
  if (node === "2d") useTransform();
});
const Shots = defineActorPool(Shot, { size: 2 });

/** A session whose `look(object)` says where the last render drew it: "x,y,z", or "hidden". */
async function openGame(physicsHz = 60, scenes = false, camera = true) {
  let drawn = new Map<Object3D, string>();
  const session = await openSession(true, physicsHz, scenes);
  const { engine } = session.handle;
  const probe = (): void => {
    drawn = new Map();
    engine.inject("renderer:three").scene.traverseVisible((object) => {
      const { position } = worldPose(object);
      drawn.set(object, position.map((value) => Math.round(value * 1000) / 1000).join());
    });
  };
  await engine.use(session.plugin(probeRenders(session, probe)));
  if (camera) engine.inject("cameraManager").set("main", MAIN_CAMERA);
  await engine.use(Shot.plugin);
  await engine.use(Shots.plugin);
  const look = (object: Object3D): string => drawn.get(object) ?? HIDDEN;
  return {
    session,
    look,
    /** One picture of `dt` seconds, then the look of `object`. */
    async picture(object: Object3D, dt = NO_STEP): Promise<string> {
      await session.handle.advance(1, dt);
      return look(object);
    },
  };
}

function spawn(session: Session, props: ShotProps, place: SpawnPlace = { at: [3, 2, 1] }) {
  return session.handle.engine.run(() => useActor(Shot).spawn(props, place));
}

/** With no place: a place alone gives the actor a 2D node. */
function spawnBare(session: Session, props: ShotProps) {
  return session.handle.engine.run(() => useActor(Shot).spawn(props));
}

/** A game whose 3D history is already read: the next actor waits for the next fixed step. */
async function openRunning(scenes = false, camera = true, physicsHz = 60) {
  const game = await openGame(physicsHz, scenes, camera);
  spawnBare(game.session, { object: new Object3D() });
  await game.session.handle.advance(3, STEP);
  return game;
}

/** Run `act` in the next `engine:update`, as the system of a game does. */
function inUpdate(session: Session, act: () => void): void {
  let done = false;
  session.handle.engine.hooks.hook("engine:update", () => {
    if (!done) act();
    done = true;
  });
}

/** The looks of `object` over 12 pictures at `hz`, `act` run in the first update of a running game. */
async function looksFrom(
  game: Awaited<ReturnType<typeof openGame>>,
  object: Object3D,
  hz: number,
  act: () => void,
): Promise<string[]> {
  await game.session.handle.advance(3, 1 / hz);
  inUpdate(game.session, act);
  const looks: string[] = [];
  for (let i = 0; i < 12; i += 1) looks.push(await game.picture(object, 1 / hz));
  return looks;
}

/** Every look is the place or nothing, and the object ends drawn at its place. */
function expectNeverAway(looks: readonly string[], place: string): void {
  expect(looks.filter((look) => look !== HIDDEN && look !== place)).toEqual([]);
  expect(looks.at(-1)).toBe(place);
}

describe.each([
  [60, 60],
  [60, 0],
  [144, 60],
  [144, 0],
])("spawned in an update, %i Hz, physicsHz %i", (hz, physicsHz) => {
  it("transform3d: never drawn away from its actor", async () => {
    const game = await openGame(physicsHz);
    const object = new Object3D();
    const looks = await looksFrom(game, object, hz, () => spawn(game.session, { object }));
    expectNeverAway(looks, PLACE);
  });

  it("transform2d: never drawn away from its actor", async () => {
    const game = await openGame(physicsHz);
    const object = new Object3D();
    const props = { object, pose: "transform2d", node: "2d" } as const;
    const looks = await looksFrom(game, object, hz, () =>
      spawn(game.session, props, { at: [3, 2] }),
    );
    expectNeverAway(looks, "3,2,0");
  });

  it("first life of a pooled actor: never drawn away from its actor", async () => {
    const game = await openGame(physicsHz);
    const object = new Object3D();
    const looks = await looksFrom(game, object, hz, () => {
      game.session.handle.engine.run(() =>
        useActorPool(Shots).acquire({ object }, { at: [3, 2, 1] }),
      );
    });
    expectNeverAway(looks, PLACE);
  });
});

describe("drawn as before", () => {
  it.each([
    ["no node, transform3d", { node: "none" }],
    ["no node, transform2d", { node: "none", pose: "transform2d" }],
    ["a 2D node read as transform3d", { node: "2d" }],
  ] as const)("%s: drawn from the first picture, not placed", async (_name, props) => {
    const { session, picture } = await openRunning();
    const object = new Object3D();
    spawnBare(session, { object, ...props });
    expect([await picture(object), await picture(object, STEP)]).toEqual(["0,0,0", "0,0,0"]);
  });

  it("a function pose: drawn where the function puts it, from the first picture", async () => {
    const { session, picture } = await openRunning();
    const object = new Object3D();
    spawn(session, { object, pose: (anchor) => anchor.position.set(7, 8, 9) });
    expect(await picture(object)).toBe("7,8,9");
  });

  it("onEnter of the first scene: at its place on the first picture", async () => {
    const { session, look } = await openGame(60, true);
    const object = new Object3D();
    const First = defineScene("First", () => {
      const shots = useActor(Shot);
      onEnter(() => void shots.spawn({ object }, { at: [3, 2, 1] }));
    });
    await startOn(session, First);
    expect(look(object)).toBe(PLACE);
  });

  it("an object the game hid stays hidden when its pose comes", async () => {
    const { session, picture } = await openRunning();
    const object = new Object3D();
    object.visible = false;
    spawn(session, { object });
    expect([await picture(object), await picture(object, STEP)]).toEqual([HIDDEN, HIDDEN]);
    object.visible = true;
    expect(await picture(object)).toBe(PLACE);
  });

  it("a placed object of a released 2D pooled actor stays drawn at its last place", async () => {
    const { session, picture } = await openGame();
    const object = new Object3D();
    const props = { object, pose: "transform2d", node: "2d" } as const;
    const pool = session.handle.engine.run(() => useActorPool(Shots));
    const id = pool.acquire(props, { at: [3, 2] });
    expect(await picture(object, STEP)).toBe("3,2,0");
    pool.release(id);
    expect(await picture(object, STEP)).toBe("3,2,0");
  });
});

describe("while an object waits for its first pose", () => {
  /** A running game with an actor spawned since the last step: its object waits. */
  async function waiting() {
    const game = await openRunning();
    const object = new Object3D();
    const id: EntityId = spawn(game.session, { object });
    expect(await game.picture(object)).toBe(HIDDEN);
    return { ...game, object, id, three: handles.get(object) };
  }

  it("detach then attach: still not drawn away, then at its place", async () => {
    const { object, three, picture } = await waiting();
    three?.detach();
    three?.attach(object);
    expect([await picture(object), await picture(object, STEP)]).toEqual([HIDDEN, PLACE]);
  });

  it("attach(other): the other waits in its turn, the first never comes back", async () => {
    const { object, three, picture, look } = await waiting();
    const other = new Object3D();
    three?.attach(other);
    expect(await picture(other)).toBe(HIDDEN);
    expect([await picture(other, STEP), look(object)]).toEqual([PLACE, HIDDEN]);
  });

  it("attach(other) on a placed handle: at its place on the next picture", async () => {
    const { object, three, picture } = await waiting();
    expect(await picture(object, STEP)).toBe(PLACE);
    const other = new Object3D();
    three?.attach(other);
    expect(await picture(other)).toBe(PLACE);
  });

  it("an actor despawned in the wait leaves nothing in the scene", async () => {
    const { session, object, id, picture } = await waiting();
    session.handle.engine.run(() => useActor(Shot).despawn(id));
    expect(await picture(object, STEP)).toBe(HIDDEN);
    expect(object.parent).toBeNull();
    // The group of the first actor of the game, and no empty group of the dead one.
    expect(session.handle.engine.inject("renderer:three").scene.children).toHaveLength(1);
  });

  it("an entity destroyed under a handle of the service ends drawn as before, not hidden for ever", async () => {
    const { session, id, picture } = await waiting();
    const object = new Object3D();
    session.handle.engine.inject("renderer:three").bind(id).attach(object);
    expect(await picture(object)).toBe(HIDDEN);
    session.handle.engine.run(() => useActor(Shot).despawn(id));
    expect(await picture(object)).toBe("0,0,0");
  });

  it("a stop in the wait disposes its resources once", async () => {
    const gone = disposals();
    const mesh = new Mesh(gone.watch(new BoxGeometry()), gone.watch(new MeshBasicMaterial()));
    const { session, picture } = await waiting();
    spawn(session, { object: mesh, dispose: false });
    expect(await picture(mesh)).toBe(HIDDEN);
    await session.handle.engine.stop();
    expect(gone.count).toBe(2);
  });

  it("with no active camera it is placed too: at its place when the camera comes", async () => {
    const game = await openRunning(false, false);
    const object = new Object3D();
    spawn(game.session, { object });
    await game.session.handle.advance(1, NO_STEP);
    game.session.handle.engine.inject("cameraManager").set("main", MAIN_CAMERA);
    expect(await game.picture(object)).toBe(HIDDEN);
    expect(await game.picture(object, STEP)).toBe(PLACE);
  });

  it.skipIf(!__GWEN_DEV__)("the no active camera warning comes on the first picture", async () => {
    const { session, picture } = await openGame(60, false, false);
    await session.handle.advance(3, STEP);
    const object = new Object3D();
    inUpdate(session, () => spawn(session, { object }));
    await picture(object, STEP);
    expect(session.warnings).toEqual([expect.stringContaining("no active camera view")]);
  });

  it("two engines: each object waits for its own actor", async () => {
    const a = await waiting();
    const b = await waiting();
    expect(await a.picture(a.object, STEP)).toBe(PLACE);
    expect(await b.picture(b.object)).toBe(HIDDEN);
    expect(await b.picture(b.object, STEP)).toBe(PLACE);
  });
});

describe("a keepAlive scene that sleeps while an object waits", () => {
  async function sleeping() {
    const game = await openRunning(true);
    const object = new Object3D();
    let shoot = false;
    const World = defineScene(
      "World",
      () => {
        const shots = useActor(Shot);
        const Shooter = defineSystem("shooter", () => {
          onUpdate(() => {
            if (shoot) shots.spawn({ object }, { at: [3, 2, 1] });
            shoot = false;
          });
        });
        useSystem(Shooter());
      },
      { keepAlive: true },
    );
    const Dungeon = defineScene("Dungeon", () => {});
    await startOn(game.session, World, Dungeon);
    const { engine } = game.session.handle;
    // Spawned by a system of the scene, so its scope sleeps with it.
    shoot = true;
    expect(await game.picture(object, STEP)).toBe(HIDDEN);
    expect((await engine.run(() => useScenes()).push("Dungeon")).ok).toBe(true);
    const back = async () => expect((await engine.run(() => useScenes()).back()).ok).toBe(true);
    return { ...game, object, back };
  }

  it("its pose comes in the sleep: not drawn before the wake, then at its place", async () => {
    const { object, picture, back } = await sleeping();
    expect([await picture(object, STEP), await picture(object, STEP)]).toEqual([HIDDEN, HIDDEN]);
    await back();
    expect(await picture(object)).toBe(PLACE);
  });

  it("it wakes before its pose: still not drawn away, then at its place", async () => {
    const { object, picture, back } = await sleeping();
    expect(await picture(object)).toBe(HIDDEN);
    await back();
    expect([await picture(object), await picture(object, STEP)]).toEqual([HIDDEN, PLACE]);
  });
});

describe("while the simulation is held, no pose can come", () => {
  /** Pictures of 144 Hz: most of them run no fixed step, and that is not a hold. */
  const SHORT = 1 / 144;
  const ORIGIN = "0,0,0";

  /**
   * Temporary, until gwen#2007 is in every gwen build: an actor made in a hold has its own place from the next
   * picture, before that it stayed at the origin for the whole hold. Every look is one of the two, and never the
   * origin after the place.
   */
  function expectOriginThenPlace(looks: readonly string[]): void {
    const first = looks.indexOf(PLACE);
    expect(looks).toEqual(looks.map((_, at) => (first === -1 || at < first ? ORIGIN : PLACE)));
  }

  /** Temporary (gwen#2007): the look after the release. Placed in the hold, it stays; if not, it waits hidden. */
  const lookAfter = (held: string): string => (held === PLACE ? PLACE : HIDDEN);

  it.each([60, 0])(
    "physicsHz %i, spawned in the onEnter of a modal: drawn as before while it is open, never at the origin after",
    async (physicsHz) => {
      const { session, picture } = await openRunning(true, true, physicsHz);
      const { engine } = session.handle;
      const object = new Object3D();
      let shoot = (): void => {};
      // The handle of the scene below: its actor outlives the modal.
      const Play = defineScene("Play", () => {
        const shots = useActor(Shot);
        shoot = () => void shots.spawn({ object }, { at: [3, 2, 1] });
      });
      const Pause = defineScene("Pause", () => onEnter(() => shoot()), { overlay: "modal" });
      await startOn(session, Play, Pause);
      expect((await engine.run(() => useScenes()).push("Pause")).ok).toBe(true);
      const open = [await picture(object, SHORT), await picture(object, STEP)];
      expectOriginThenPlace(open);
      expect((await engine.run(() => useScenes()).back()).ok).toBe(true);
      const after: string[] = [];
      for (let i = 0; i < 6; i += 1) after.push(await picture(object, SHORT));
      expectNeverAway(after, PLACE);
    },
  );

  it("a hold that starts while an object waits: drawn as before, then it waits again", async () => {
    const { session, picture } = await openRunning();
    const object = new Object3D();
    spawn(session, { object });
    expect(await picture(object)).toBe(HIDDEN);
    const release = session.handle.engine.time.holdSimulation();
    const held = await picture(object, STEP);
    expectOriginThenPlace([held]);
    release();
    expect([await picture(object), await picture(object, STEP)]).toEqual([lookAfter(held), PLACE]);
  });

  it("a hold that starts and ends between two pictures changes nothing", async () => {
    const { session, picture } = await openRunning();
    const object = new Object3D();
    spawn(session, { object });
    session.handle.engine.time.holdSimulation()();
    expect([await picture(object), await picture(object, STEP)]).toEqual([HIDDEN, PLACE]);
  });

  it.each([60, 0])(
    "physicsHz %i, a hold released or taken and released in an update: no picture at the origin after it",
    async (physicsHz) => {
      const { session, picture } = await openRunning(false, true, physicsHz);
      const { time } = session.handle.engine;
      const object = new Object3D();
      const release = time.holdSimulation();
      spawn(session, { object });
      const held = await picture(object, STEP);
      expectOriginThenPlace([held]);
      // The pass that releases began held: it commits nothing, its picture has no new pose.
      inUpdate(session, release);
      const after = [await picture(object, STEP), await picture(object, STEP)];
      expect(after).toEqual([lookAfter(held), PLACE]);
      const other = new Object3D();
      inUpdate(session, () => {
        spawn(session, { object: other });
        time.holdSimulation()();
      });
      expect([await picture(other, STEP), await picture(other, STEP)]).toEqual([HIDDEN, PLACE]);
    },
  );
});
