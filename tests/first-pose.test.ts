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
    // Placed one picture earlier from gwenjs/gwen#2130 on. Never at another place.
    expect([HIDDEN, PLACE]).toContain(await picture(object));
    expect(await picture(object, STEP)).toBe(PLACE);
  });
});

describe("while the simulation is held", () => {
  /** Pictures of 144 Hz: most of them run no fixed step, and that is not a hold. */
  const SHORT = 1 / 144;

  it.each([60, 0])(
    "physicsHz %i, spawned in the onEnter of a modal: at its place from the first picture, and after the close",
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
      expect(open).toEqual([PLACE, PLACE]);
      expect((await engine.run(() => useScenes()).back()).ok).toBe(true);
      const after: string[] = [];
      for (let i = 0; i < 6; i += 1) after.push(await picture(object, SHORT));
      expect(after).toEqual(after.map(() => PLACE));
    },
  );

  it.each([60, 0])(
    "physicsHz %i, a scene change whose async onEnter spawns then awaits: at its place from the next picture, no jump at the end",
    async (physicsHz) => {
      const { session, picture } = await openRunning(true, true, physicsHz);
      const { engine } = session.handle;
      const object = new Object3D();
      let load = (): void => {};
      const loaded = new Promise<void>((done) => {
        load = done;
      });
      let spawned = (): void => {};
      const entered = new Promise<void>((done) => {
        spawned = done;
      });
      const Level = defineScene("Level", () => {});
      const Next = defineScene("Next", () => {
        const shots = useActor(Shot);
        onEnter(async () => {
          shots.spawn({ object }, { at: [3, 2, 1] });
          spawned();
          await loaded;
        });
      });
      await startOn(session, Level, Next);
      const change = engine.run(() => useScenes()).replace("Next");
      await entered;
      expect(engine.time.simulationHoldReasons).toEqual(["navigation"]);
      const during = [await picture(object, SHORT), await picture(object, STEP)];
      expect(during).toEqual([PLACE, PLACE]);
      load();
      expect((await change).ok).toBe(true);
      expect(engine.time.simulationPaused).toBe(false);
      const after: string[] = [];
      for (let i = 0; i < 6; i += 1) after.push(await picture(object, SHORT));
      expect(after).toEqual(after.map(() => PLACE));
    },
  );

  it("a hold that starts while an object waits: at its place from the next picture, and after the release", async () => {
    const { session, picture } = await openRunning();
    const object = new Object3D();
    spawn(session, { object });
    expect(await picture(object)).toBe(HIDDEN);
    const release = session.handle.engine.time.holdSimulation();
    expect(await picture(object, STEP)).toBe(PLACE);
    release();
    expect([await picture(object), await picture(object, STEP)]).toEqual([PLACE, PLACE]);
  });

  it("a hold that starts and ends between two pictures changes nothing", async () => {
    const { session, picture } = await openRunning();
    const object = new Object3D();
    spawn(session, { object });
    session.handle.engine.time.holdSimulation()();
    expect([await picture(object), await picture(object, STEP)]).toEqual([HIDDEN, PLACE]);
  });

  it.each([60, 0])(
    "physicsHz %i, a hold released in an update keeps the place, one taken and released in an update draws nothing away",
    async (physicsHz) => {
      const { session, picture } = await openRunning(false, true, physicsHz);
      const { time } = session.handle.engine;
      const object = new Object3D();
      const release = time.holdSimulation();
      spawn(session, { object });
      expect(await picture(object, STEP)).toBe(PLACE);
      // The pass that releases began held: it commits nothing, its picture keeps the pose of the hold.
      inUpdate(session, release);
      expect([await picture(object, STEP), await picture(object, STEP)]).toEqual([PLACE, PLACE]);
      const other = new Object3D();
      inUpdate(session, () => {
        spawn(session, { object: other });
        time.holdSimulation()();
      });
      expect([await picture(other, STEP), await picture(other, STEP)]).toEqual([HIDDEN, PLACE]);
    },
  );
});

/** The two node kinds: the props of a shot, and a place of that kind. */
const KINDS = {
  "3d": {
    props: { node: "3d", pose: "transform3d" },
    at: (x: number, y: number, z: number): SpawnPlace => ({ at: [x, y, z] }),
  },
  "2d": {
    props: { node: "2d", pose: "transform2d" },
    at: (x: number, y: number): SpawnPlace => ({ at: [x, y] }),
  },
} as const;

describe.each([
  ["3d", 60, PLACE, [HIDDEN, "13,2,1", "13,2,1", "13,2,1"]],
  ["3d", 0, PLACE, [HIDDEN, "13,2,1", "13,2,1", "13,2,1"]],
  // The core gives a 2D child its world pose when it is spawned: nothing to wait for.
  ["2d", 60, "3,2,0", ["13,2,0", "13,2,0", "13,2,0", "13,2,0"]],
  ["2d", 0, "3,2,0", ["13,2,0", "13,2,0", "13,2,0", "13,2,0"]],
] as const)("made in an update of a hold, %s node, physicsHz %i", (node, physicsHz, own, child) => {
  const { props, at } = KINDS[node];

  /** The looks of `object` in the picture of `act`, then in the three next pictures of the hold. */
  async function heldLooks(
    game: Awaited<ReturnType<typeof openGame>>,
    object: Object3D,
    act: () => void,
  ): Promise<string[]> {
    game.session.handle.engine.time.holdSimulation();
    inUpdate(game.session, act);
    const looks: string[] = [];
    for (let i = 0; i < 4; i += 1) looks.push(await game.picture(object, STEP));
    return looks;
  }

  it("by the own update of a modal: hidden for one picture, then at its place while the menu is open and after", async () => {
    const { session, picture } = await openRunning(true, true, physicsHz);
    const { engine } = session.handle;
    const object = new Object3D();
    let shoot = (): void => {};
    let spawned = false;
    const Play = defineScene("Play", () => {
      const shots = useActor(Shot);
      shoot = () => void shots.spawn({ object, ...props }, at(3, 2, 1));
    });
    const Menu = defineSystem("menu", () => {
      onUpdate(() => {
        if (!spawned) shoot();
        spawned = true;
      });
    });
    const Pause = defineScene("Pause", () => void useSystem(Menu()), { overlay: "modal" });
    await startOn(session, Play, Pause);
    expect((await engine.run(() => useScenes()).push("Pause")).ok).toBe(true);
    const open = [await picture(object, STEP), await picture(object, STEP)];
    expect(open).toEqual([HIDDEN, own]);
    expect(await picture(object, STEP)).toBe(own);
    expect((await engine.run(() => useScenes()).back()).ok).toBe(true);
    expect([await picture(object, STEP), await picture(object, STEP)]).toEqual([own, own]);
  });

  it("under a parent: never away from its world place", async () => {
    const game = await openRunning(false, true, physicsHz);
    const parent = spawn(game.session, { object: new Object3D(), ...props }, at(3, 2, 1));
    await game.session.handle.advance(3, STEP);
    const object = new Object3D();
    const looks = await heldLooks(game, object, () =>
      spawn(game.session, { object, ...props }, { ...at(10, 0, 0), parent: { entityId: parent } }),
    );
    expect(looks).toEqual(child);
  });

  it("an actor whose own place is the origin is seen: hidden for one picture, then drawn at 0, 0, 0", async () => {
    const game = await openRunning(false, true, physicsHz);
    const object = new Object3D();
    const looks = await heldLooks(game, object, () =>
      spawn(game.session, { object, ...props }, at(0, 0, 0)),
    );
    expect(looks).toEqual([HIDDEN, "0,0,0", "0,0,0", "0,0,0"]);
  });

  it("an actor with no node stays drawn, not placed: no pose will come", async () => {
    const game = await openRunning(false, true, physicsHz);
    const object = new Object3D();
    const looks = await heldLooks(game, object, () =>
      spawnBare(game.session, { object, pose: props.pose, node: "none" }),
    );
    expect(looks).toEqual(["0,0,0", "0,0,0", "0,0,0", "0,0,0"]);
  });
});

/** An actor given back to its pool is out of the game: hidden in a hold, as outside a hold. */
describe("a pooled actor given back, transform2d", () => {
  const props = { node: "2d", pose: "transform2d" } as const;

  /** A running game, and a pool whose other actor is taken: the next one given back is the next one taken. */
  async function openPool(physicsHz: number) {
    const game = await openRunning(false, true, physicsHz);
    const { engine } = game.session.handle;
    const pool = engine.run(() => useActorPool(Shots));
    pool.acquire({ object: new Object3D(), ...props }, { at: [0, 0] });
    /** The looks of `object` in the three next pictures. */
    const looks = async (object: Object3D): Promise<string[]> => [
      await game.picture(object, STEP),
      await game.picture(object, STEP),
      await game.picture(object, STEP),
    ];
    /** An actor given back before the hold, and an object bound to it in the hold. */
    const boundInHold = async () => {
      const id = pool.acquire({ object: new Object3D(), ...props }, { at: [3, 2] });
      await game.session.handle.advance(2, STEP);
      pool.release(id);
      await game.session.handle.advance(2, STEP);
      const release = engine.time.holdSimulation();
      const object = new Object3D();
      engine.inject("renderer:three").bind(id, "transform2d").attach(object);
      return { id, object, release };
    };
    return { engine, pool, looks, boundInHold };
  }

  it("physicsHz 60, made then given back in the hold before a picture: hidden in the hold and after", async () => {
    const { engine, pool, looks } = await openPool(60);
    const release = engine.time.holdSimulation();
    const object = new Object3D();
    pool.release(pool.acquire({ object, ...props }, { at: [3, 2] }));
    expect(await looks(object)).toEqual([HIDDEN, HIDDEN, HIDDEN]);
    release();
    expect(await looks(object)).toEqual([HIDDEN, HIDDEN, HIDDEN]);
  });

  it.each([60, 0])(
    "physicsHz %i, given back before the hold, then bound: hidden in the hold and after",
    async (physicsHz) => {
      const { looks, boundInHold } = await openPool(physicsHz);
      const { object, release } = await boundInHold();
      expect(await looks(object)).toEqual([HIDDEN, HIDDEN, HIDDEN]);
      release();
      expect(await looks(object)).toEqual([HIDDEN, HIDDEN, HIDDEN]);
    },
  );

  it.each([60, 0])(
    "physicsHz %i, taken again in the hold: at its new place on the next picture, and after",
    async (physicsHz) => {
      const { pool, looks, boundInHold } = await openPool(physicsHz);
      const { id, object, release } = await boundInHold();
      expect(await looks(object)).toEqual([HIDDEN, HIDDEN, HIDDEN]);
      expect(pool.acquire({ object: new Object3D(), ...props }, { at: [9, 8] })).toBe(id);
      expect(await looks(object)).toEqual(["9,8,0", "9,8,0", "9,8,0"]);
      release();
      expect(await looks(object)).toEqual(["9,8,0", "9,8,0", "9,8,0"]);
    },
  );
});
