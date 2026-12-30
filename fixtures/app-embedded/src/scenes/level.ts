import { BrowserSizeProvider, RenderHostPlugin, ScreenPlugin } from "@gwenjs/renderer-core";
import { ThreeRendererPlugin } from "@gwenjs/renderer-three";
import { createEngine } from "#gwen/core";
import { defineScene, onEnter } from "#gwen/scene";

declare global {
  interface Window {
    /** Gives the game of `/?640x360` another size, in CSS pixels. */
    giveSize?: (width: number, height: number) => void;
  }
}

/**
 * Starts a game in `#game`, as a page that puts a game in one of its elements does. It is all green.
 * `/?640x360`: the game has this size, whatever the size of the element, at the density of the screen.
 * `/?deep`: the game takes the size of an element that is deeper in the page than the canvas.
 */
export const Level = defineScene("level", () => {
  onEnter(async () => {
    const container = document.getElementById("game");
    if (container === null) throw new Error("no #game in the page");
    const engine = await createEngine({ variant: "light", maxEntities: 16 });
    await engine.use(RenderHostPlugin({ container }));
    const [width = 0, height = 0] = location.search.slice(1).split("x").map(Number);
    if (width > 0) {
      engine.provide("screenSizeProvider", {
        getSize: () => ({ width, height, dpr: devicePixelRatio }),
        subscribe(tell) {
          window.giveSize = (w, h) => tell(w, h, devicePixelRatio);
          return () => delete window.giveSize;
        },
      });
    }
    if (location.search === "?deep") {
      container.innerHTML = '<div style="height: 100%"><div style="height: 100%"></div></div>';
      const deep = container.querySelector<HTMLElement>("div > div > div");
      engine.provide("screenSizeProvider", BrowserSizeProvider(deep));
    }
    await engine.use(ScreenPlugin());
    await engine.use(ThreeRendererPlugin({ clearColor: 0x00ff00 }));
    await engine.start();
  });
});
