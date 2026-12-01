import { GwenError, RENDERER_CONTRACT_VERSION } from "@gwenjs/schema";
import { definePlugin } from "@gwenjs/kit/plugin";
import { Scene } from "three";
import "./augment.js";
import type { ThreeRendererOptions, ThreeRendererService } from "./types.js";

const DEFAULTS: ThreeRendererOptions = {
  layer: "world",
  order: 0,
  antialias: false,
  clearColor: 0x000000,
};

function createInertService(options: ThreeRendererOptions): ThreeRendererService {
  const layer = options.layer ?? "world";
  return {
    name: "renderer:three",
    contractVersion: RENDERER_CONTRACT_VERSION,
    kind: "surface",
    layers: { [layer]: { order: options.order ?? 0, coordinate: "world" } },
    scene: new Scene(),
    mount() {},
    unmount() {},
    resize() {},
    getLayerElement(layerName: string): HTMLCanvasElement {
      throw new GwenError("RENDERER:UNKNOWN_LAYER", `Unknown layer "${layerName}".`, {
        composable: "ThreeRendererService.getLayerElement",
      });
    },
    renderViews() {},
  };
}

/** Three.js renderer plugin. Inert: the surface renderer replaces the service. */
export const ThreeRendererPlugin = definePlugin(
  {
    provides: ["renderer:three"],
    options: {
      defaults: DEFAULTS,
      validate: () => [],
    },
  },
  (options) => ({
    name: "@gwenjs/renderer-three",
    setup(engine) {
      engine.provide("renderer:three", createInertService(options));
    },
  }),
);
