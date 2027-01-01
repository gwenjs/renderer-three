import { definePlugin } from "@gwenjs/kit/plugin";
import type { BuildTilemapPhysicsChunksInput } from "@gwenjs/physics2d/tilemap";
import type { BackdropStyle, SceneryLook, TilesLook } from "@gwenjs/renderer-three/backdrop";
import type { BoxLook, ImageLook } from "@gwenjs/renderer-three/visual";

/** What one actor draws. A box is a look of `#gwen/visual`, at the place of the actor. */
export interface DecorProps {
  readonly tiles?: readonly TilesLook[];
  /** After the maps, for `set` too. */
  readonly scenery?: readonly SceneryLook[];
  readonly box?: BoxLook;
  readonly image?: ImageLook;
  readonly at?: readonly [x: number, y: number];
  readonly turn?: number;
  readonly scale?: number;
  /** The actor changes the first tile of each map after the call. */
  readonly spoil?: boolean;
}

/** A map that is drawn and that has collisions. */
export interface SolidLook extends TilesLook {
  readonly grid: BuildTilemapPhysicsChunksInput;
  readonly at: readonly [x: number, y: number];
}

/** One box of the collisions: its sides, in world units. */
export type Sides = readonly [x0: number, y0: number, x1: number, y1: number];

/** What the Playwright spec drives. */
export interface BackdropLab {
  /** Makes one actor. Its number, or the code and the message of what its factory threw. */
  add(props: DecorProps): Promise<number | string>;
  remove(id: number): void;
  /** Draws a map, and gives the same object to the collisions. Their boxes, with `at` as `origin`. */
  solid(look: SolidLook): Promise<readonly Sides[]>;
  /** Takes the actor of a pool, and gives it back. */
  take(props: DecorProps): Promise<number | string>;
  release(id: number): void;
  set(id: number, nth: number, change: Omit<BackdropStyle, "front">): void;
  /** Loads a picture before a map asks for it. */
  preload(url: string): Promise<void>;
  /** `code message` of what came on `engine.errors`. */
  errors(): readonly string[];
  /** The draw calls of the last picture, then the geometries, textures and programs on the card. */
  info(): readonly number[];
  /** Points the camera of a viewport. */
  look(x: number, y: number, zoom?: number, turn?: number, viewport?: string, tilt?: number): void;
  /** Points a camera with a perspective at (x, 0), from this distance. It can lean. */
  far(distance: number, lean?: number, x?: number, near?: number): void;
  /** No viewport has a camera. */
  blind(): void;
  /** Two viewports, `main` and `right`, half of the screen each. */
  split(): void;
  /** Goes to a scene that draws `scene` in its factory and `system` in a system of its own. */
  push(looks: { readonly scene: TilesLook; readonly system: TilesLook }): Promise<boolean>;
  back(): Promise<boolean>;
}

declare global {
  interface Window {
    backdropLab?: Partial<BackdropLab>;
  }
}

export const lab: Partial<BackdropLab> = {};

/** Hands the lab to the spec, and points a flat camera at (0, 0). */
export default definePlugin(() => ({
  name: "backdrop:lab",
  setup(engine) {
    const cameras = engine.inject("cameraManager");
    lab.look = (x, y, zoom = 1, turn = 0, viewportId = "main", tilt = 0) =>
      cameras.set(viewportId, {
        worldTransform: { position: { x, y, z: 0 }, rotation: { x: tilt, y: 0, z: turn } },
        projection: { type: "orthographic", zoom, near: -1000, far: 1000 },
        viewportId,
        active: true,
        priority: 0,
      });
    lab.far = (z, lean = 0, x = 0, near = 1) =>
      cameras.set("main", {
        worldTransform: { position: { x, y: 0, z }, rotation: { x: lean, y: 0, z: 0 } },
        projection: { type: "perspective", fov: 1, near, far: 2000 },
        viewportId: "main",
        active: true,
        priority: 0,
      });
    lab.blind = () => cameras.clearFrame();
    lab.split = () => {
      const viewports = engine.inject("viewportManager");
      viewports.set("main", { x: 0, y: 0, width: 0.5, height: 1 });
      viewports.set("right", { x: 0.5, y: 0, width: 0.5, height: 1 });
    };
    engine.inject("renderer:three").scene.onBeforeRender = ({ info }) => {
      const { memory, programs, render } = info;
      lab.info = () => [render.calls, memory.geometries, memory.textures, programs?.length ?? 0];
    };
    lab.look(0, 0);
    window.backdropLab = lab;
  },
}));
