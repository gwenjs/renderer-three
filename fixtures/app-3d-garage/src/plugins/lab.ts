import { definePlugin } from "@gwenjs/kit/plugin";
import type { NavigationResult } from "@gwenjs/schema";

/** What the Playwright spec drives: the scene navigator of the page's engine. */
export interface GarageLab {
  go(scene: "garage" | "street"): Promise<NavigationResult>;
}

declare global {
  interface Window {
    garageLab?: GarageLab;
  }
}

/** Points the main camera at the crates and hands the navigator to the spec. */
export default definePlugin(() => ({
  name: "garage:lab",
  setup(engine) {
    engine.inject("cameraManager").set("main", {
      worldTransform: { position: { x: 0, y: 0, z: 6 }, rotation: { x: 0, y: 0, z: 0 } },
      projection: { type: "perspective", fov: Math.PI / 3, near: 0.1, far: 100 },
      viewportId: "main",
      active: true,
      priority: 0,
    });
    window.garageLab = { go: (scene) => engine.inject("scenes").replace(scene) };
  },
}));
