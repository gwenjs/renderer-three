import { definePlugin } from "@gwenjs/kit/plugin";
import { StaticSizeProvider } from "@gwenjs/renderer-core";

/** `/?640x360`: the game has this size, whatever the size of its page. */
const [width = 0, height = 0] = location.search.slice(1).split("x").map(Number);

export default definePlugin(
  { options: { defaults: {} }, provides: () => (width > 0 ? ["screenSizeProvider"] : []) },
  () => ({
    name: "body:size",
    setup(engine) {
      if (width === 0) return;
      const size = { width, height, dpr: devicePixelRatio };
      engine.provide("screenSizeProvider", StaticSizeProvider(size));
    },
  }),
);
