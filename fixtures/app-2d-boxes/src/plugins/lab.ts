import { definePlugin } from "@gwenjs/kit/plugin";
import type { BoxLook, ImageLook } from "@gwenjs/renderer-three/visual";

/** One actor of the board: its looks, in the order they are made. */
export interface PieceProps {
  readonly looks: readonly BoxLook[];
  readonly images?: readonly ImageLook[];
  /** The place of the actor. `null`: the actor has no transform. */
  readonly at: readonly [x: number, y: number] | null;
  readonly turn?: number;
  readonly scale?: readonly [x: number, y: number];
  /** It moves from its first step, in units by second, between 200 on the left and 200 on the right. */
  readonly speed?: number;
}

/** What the Playwright spec drives. */
export interface BoardLab {
  /** Makes one actor in the board. The id is for `remove`, `move` and `change`. */
  add(props: PieceProps): Promise<number>;
  remove(id: number): void;
  change(id: number, look: number, change: Partial<BoxLook>): void;
  changeImage(id: number, image: number, change: Partial<ImageLook>): void;
  /** Loads a picture. Resolves with the code of the failure, or with nothing. */
  preload(url: string): Promise<string | undefined>;
  /** The codes and the urls that came on `engine.errors`. */
  errors(): readonly string[];
  /** Why: the error that each of them brings, as a text. */
  reasons(): readonly string[];
  /** Takes an actor out of a pool of the board, and gives it back. */
  take(props: PieceProps): Promise<number>;
  release(id: number): void;
  /** Like `take`, at once: it works while the board is covered and has no frame. */
  retake(props: PieceProps): number;
  /** Adds a red three.js plane of the game at (0, 0, z), 60 by 60, at a draw order. */
  plane(order: number, z?: number): void;
  /** Covers each view with black and white squares of one pixel of the canvas. */
  chessboard(): void;
  /** Where gwen put the last actor with a speed, for the last picture: between its two last steps. */
  place(): number;
  /** Points a camera at (x, 0). `null`: the game has no camera. */
  look(x: number | null, zoom?: number): void;
  /**
   * Points a camera with a perspective at (0, 0), from this distance: it sees as many units in height. `lean`, in
   * radians: it looks up from below.
   */
  far(distance: number, lean?: number): void;
  /** Splits the screen in two viewports, `main` and `right`: at half its width, or at this part of it. */
  split(at?: number, down?: boolean): void;
  /** Points a camera at (0, 0) in each of these viewports. The other ones have none. */
  film(viewports: readonly string[]): void;
  /** Adds a small viewport with a camera, over the top right corner of `main`: 256 by 144. */
  minimap(zoom?: number): void;
  push(scene: "menu" | "cave"): Promise<{ readonly ok: boolean }>;
  back(): Promise<{ readonly ok: boolean }>;
  stop(): Promise<void>;
}

declare global {
  interface Window {
    boardLab?: Partial<BoardLab>;
  }
}

export const lab: Partial<BoardLab> = {};

/** Hands the lab to the spec, and points a flat camera at (0, 0) unless the page is `/?bare`. */
export default definePlugin(() => ({
  name: "board:lab",
  setup(engine) {
    const cameras = engine.inject("cameraManager");
    const point = (viewportId: string, x: number, zoom = 1): void =>
      cameras.set(viewportId, {
        worldTransform: { position: { x, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 } },
        projection: { type: "orthographic", zoom, near: -1000, far: 1000 },
        viewportId,
        active: true,
        priority: 0,
      });
    lab.look = (x, zoom) => {
      cameras.clearFrame();
      if (x !== null) point("main", x, zoom);
    };
    lab.far = (z, lean = 0) => {
      const position = { x: 0, y: -z * Math.sin(lean), z: z * Math.cos(lean) };
      cameras.set("main", {
        worldTransform: { position, rotation: { x: lean, y: 0, z: 0 } },
        projection: { type: "perspective", fov: 2 * Math.atan(0.5), near: 1, far: 5000 },
        viewportId: "main",
        active: true,
        priority: 0,
      });
    };
    lab.film = (ids) => {
      cameras.clearFrame();
      for (const id of ids) point(id, 0);
    };
    lab.split = (at = 0.5, down = false) => {
      const viewports = engine.inject("viewportManager");
      const [width, height] = down ? [1, at] : [at, 1];
      viewports.set("main", { x: 0, y: 0, width, height });
      viewports.set(
        "right",
        down
          ? { x: 0, y: at, width: 1, height: 1 - at }
          : { x: at, y: 0, width: 1 - at, height: 1 },
      );
    };
    lab.minimap = (zoom) => {
      engine.inject("viewportManager").set("mini", { x: 0.8, y: 0, width: 0.2, height: 0.2 });
      point("mini", 0, zoom);
    };
    if (location.search !== "?bare") lab.look(0);
    window.boardLab = lab;
  },
}));
