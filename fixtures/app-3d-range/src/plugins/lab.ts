import { definePlugin } from "@gwenjs/kit/plugin";
import type { Mesh } from "three";

/** What the Playwright spec reads and writes on the page. */
export interface RangeLab {
  /** Pictures shown so far: the spec counts them. */
  picture: number;
  /** Set by the spec: the next `onUpdate` of the game spawns one actor of each kind. */
  shoot: boolean;
  /** Set by the spec: where the pause menu spawns, in its `onEnter` or in its first update. */
  menu: "enter" | "update";
  /** Spawns a placed actor, a physics body and a 2D actor, owned by the scene below the menu. */
  spawnHeld?: () => void;
  /** Opens the pause menu, a modal: it holds the simulation. */
  pause?: () => Promise<{ readonly ok: boolean }>;
  /** Closes the pause menu. */
  back?: () => Promise<{ readonly ok: boolean }>;
  /** One line per mesh: the picture it was made in, and where three.js drew it, picture by picture. */
  readonly shots: { kind: string; mesh: Mesh; born: number; draws: [number, string][] }[];
}

declare global {
  interface Window {
    rangeLab?: RangeLab;
  }
}

export const lab: RangeLab = { picture: 0, shoot: false, menu: "enter", shots: [] };

/** `onBeforeRender` runs when three.js draws the mesh: the world position it is drawn at. */
export function noteDraws(kind: string, mesh: Mesh): void {
  const shot: RangeLab["shots"][number] = { kind, mesh, born: lab.picture, draws: [] };
  lab.shots.push(shot);
  mesh.onBeforeRender = () => {
    const at = mesh.matrixWorld.elements
      .slice(12, 15)
      .map((value) => Math.round(value * 100) / 100);
    shot.draws.push([lab.picture, at.join()]);
  };
}

/** Points the main camera at the range and hands the lab to the spec. */
export default definePlugin(() => ({
  name: "range:lab",
  setup(engine) {
    engine.inject("cameraManager").set("main", {
      worldTransform: { position: { x: 0, y: 0, z: 12 }, rotation: { x: 0, y: 0, z: 0 } },
      projection: { type: "perspective", fov: Math.PI / 3, near: 0.1, far: 100 },
      viewportId: "main",
      active: true,
      priority: 0,
    });
    window.rangeLab = lab;
  },
}));
