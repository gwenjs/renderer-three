import { definePlugin } from "@gwenjs/kit/plugin";
import type { BoxLook } from "@gwenjs/renderer-three/visual";

/** One actor of the board: its looks, in the order they are made. */
export interface PieceProps {
  readonly looks: readonly BoxLook[];
  /** The place of the actor. `null`: the actor has no transform. */
  readonly at: readonly [x: number, y: number] | null;
  readonly turn?: number;
  readonly scale?: readonly [x: number, y: number];
}

/** What the Playwright spec drives. */
export interface BoardLab {
  /** Makes one actor in the board. The id is for `remove`, `move` and `change`. */
  add(props: PieceProps): Promise<number>;
  remove(id: number): void;
  change(id: number, look: number, change: Partial<BoxLook>): void;
  /** Adds a red three.js plane of the game at (0, 0), 60 by 60, at a draw order. */
  plane(order: number): void;
  stop(): Promise<void>;
}

declare global {
  interface Window {
    boardLab?: Partial<BoardLab>;
  }
}

export const lab: Partial<BoardLab> = {};

/** Points a flat camera at (0, 0) and hands the lab to the spec. */
export default definePlugin(() => ({
  name: "board:lab",
  setup(engine) {
    engine.inject("cameraManager").set("main", {
      worldTransform: { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 } },
      projection: { type: "orthographic", zoom: 1, near: -1000, far: 1000 },
      viewportId: "main",
      active: true,
      priority: 0,
    });
    window.boardLab = lab;
  },
}));
