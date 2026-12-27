import { definePlugin } from "@gwenjs/kit/plugin";
import type { LayerHost } from "@gwenjs/schema";
import "./augment.js";
import { createThreeService } from "./service.js";
import type { ThreeRendererOptions } from "./types.js";

const DEFAULTS: ThreeRendererOptions = {
  layer: "world",
  order: 0,
  antialias: false,
  clearColor: 0x000000,
};

/** Three.js surface renderer plugin: registers one canvas layer on the render host. */
export const ThreeRendererPlugin = definePlugin(
  {
    provides: ["renderer:three"],
    options: {
      defaults: DEFAULTS,
      validate: () => [],
    },
  },
  (options) => {
    let host: LayerHost | undefined;
    return {
      name: "@gwenjs/renderer-three",
      requires: { services: ["layerManager", "transform:2d", "transform:3d"] },
      setup(engine) {
        const service = createThreeService(engine.logger.child("@gwenjs/renderer-three"), options, {
          transform2d: engine.inject("transform:2d"),
          transform3d: engine.inject("transform:3d"),
          time: engine.time,
        });
        engine.provide("renderer:three", service);
        host = engine.inject("layerManager");
        host.register(service);
      },
      teardown() {
        host?.unregister("renderer:three");
        host = undefined;
      },
    };
  },
);
