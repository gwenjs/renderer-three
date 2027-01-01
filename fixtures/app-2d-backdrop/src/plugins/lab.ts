import { definePlugin } from "@gwenjs/kit/plugin";
import type { BackdropStyle, TilesLook } from "@gwenjs/renderer-three/backdrop";
import type { BoxLook } from "@gwenjs/renderer-three/visual";

/** What one actor draws. A box is a look of `#gwen/visual`, at the place of the actor. */
export interface DecorProps {
  readonly tiles?: readonly TilesLook[];
  readonly box?: BoxLook;
  readonly at?: readonly [x: number, y: number];
  /** The actor changes the first tile of each map after the call. */
  readonly spoil?: boolean;
}

/** What the Playwright spec drives. */
export interface BackdropLab {
  /** Makes one actor. Its number, or the code and the message of what its factory threw. */
  add(props: DecorProps): Promise<number | string>;
  remove(id: number): void;
  /** Takes the actor of a pool, and gives it back. */
  take(props: DecorProps): Promise<number | string>;
  release(id: number): void;
  set(id: number, tiles: number, change: Omit<BackdropStyle, "front">): void;
  /** Loads a picture before a map asks for it. */
  preload(url: string): Promise<void>;
  /** `code message` of what came on `engine.errors`. */
  errors(): readonly string[];
  /** The draw calls of the last picture, then the geometries, textures and programs on the card. */
  info(): readonly number[];
  /** Points the camera of a viewport. */
  look(x: number, y: number, zoom?: number, turn?: number, viewport?: string, tilt?: number): void;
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
