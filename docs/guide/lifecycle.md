# Canvas and lifecycle

## The canvas

The plugin creates its own canvas and removes it. When the engine starts, the render host mounts the renderer and the host root holds exactly one `<canvas data-gwen-layer="renderer:three:world">` (the layer name is the `layer` option). The canvas fills the root; the host orders it among the other renderers with the `order` option. A plugin installed after the start is mounted at once.

### The size in the page

Each side of the canvas is `100%` of the root. Where that is 0, the canvas takes the size that gwen gives: this is the height of a `body` that writes none. So a page with no CSS shows the game. The renderer writes these two sides again each time gwen gives a size: give your size to the root, not to the canvas. Where a side is `100%` of 0, that size also wins over a smaller `min-height` or `min-width` of your page on `canvas`.

Three pages need a line of CSS:

- **No CSS at all.** The browser gives `body` a margin, so the page can get a scroll bar. When that bar takes a part of the width, the picture is a little squeezed and blurred. Add `body { margin: 0 }`.
- **A text or a padding in a `body` with no height.** The canvas has the height of the text and of the padding, so the picture is squashed. Give a height to `body` with `html, body { height: 100%; margin: 0 }`, or put the game in an element of its own, with a size.
- **An element that closes to a height of 0.** A game with its own size, from a `screenSizeProvider`, goes out of it. Add `overflow: hidden` to the element.

This is measured in Chromium. In Firefox and in WebKit, only the CSS rule of the canvas was measured, on a page with no game: it gives the same sizes.

### The pixels of the canvas

The canvas has one pixel for each pixel of the screen that its box covers, so the picture is sharp at any place in the page, also at a density that is not whole, such as 1.25 or 1.5. The browser counts these pixels after a picture, and the next picture takes the count. So one picture can be slightly blurred after the game changes its place or its size, and a game that moves in its page at each picture can stay so while it moves. A `transform` of your page that moves the game by a part of a pixel blurs it too: to put the game in the middle, take `margin` or a grid, not `translate(-50%, -50%)`.

The canvas has the size that gwen gives times the density, rounded, until the browser has counted, and where the box is not the one of the game: a game with its own size keeps its number of pixels, and the page stretches the picture. A box within `density / 2 + 1.5` pixels of that size is the one of the game. So a game with its own size can get one or two pixels more, when its element has nearly that size: at a density of 3, a game of 200 in an element of 200.5 gets 602 pixels and not 600.

This is measured in Chromium. Firefox tells the count too, but no game was measured there. Safari does not tell it, so the picture can be slightly blurred there.

The renderer lives inside the plugin of one engine: two engines on one page have two canvases, and stopping one leaves the other drawing.

## Views

At each `engine:render` the renderer draws once per active camera view. Each view has its own viewport and scissor. The renderer's own pixel ratio stays at 1: see [the pixels of the canvas](#the-pixels-of-the-canvas).

With no active camera the canvas is cleared and nothing is drawn. In a development build, if the scene holds something to draw, one warning is logged per mount: `The three.js renderer has objects to draw but no active camera view.` A production build logs nothing.

Once a game has called `useBox` or `useImage` of [the visual entry](./../api/index.md#the-visual-entry), each viewport with no active camera is drawn from (0, 0) at zoom 1, without the warning. It takes the same pixels of the canvas as with a camera.

## No WebGL2

If the browser cannot create a WebGL2 context, the host unregisters the renderer and reports [`RENDERER_THREE:WEBGL_UNAVAILABLE`](./../api/errors.md#renderer-three-webgl-unavailable) on `engine.errors`, with the three.js error as `cause`. No canvas is left. The engine and the other renderers keep running, and the start does not fail.

```ts
import type { GwenEngine } from "@gwenjs/core";

export function watchWebgl(engine: GwenEngine, showFallback: () => void): void {
  engine.errors.on((event) => {
    if (event.code === "RENDERER_THREE:WEBGL_UNAVAILABLE") showFallback();
  });
}
```

For a headless test, pass `createRenderer` in the plugin options. It returns an object with the `RendererLike` methods, so a test does not need a GPU. A function cannot come from `gwen.config.ts`: install `ThreeRendererPlugin({ createRenderer })` yourself.

## Stop and hot reload

`engine.stop()` removes the canvas and calls `dispose` and `forceContextLoss` on the renderer. It also disposes every geometry, material and texture under the scene, each one once. If the end of an actor has just disposed one, the stop does not dispose it again, unless a picture was drawn since: an object that you added to `scene` can still use it, and three.js then puts it back on the graphics card. A texture is released when it sits on a material property such as `map`; a texture used as `scene.background`, as `scene.environment` or as a uniform is not. To keep an object, call `detach()` before the stop, or attach it with `useThree({ dispose: false })`: the stop ends the actor first, and that only detaches the object. Its resources are then yours to dispose.

Removing the plugin (`unuse`) tears the same things down, but it ends no actor: the resources of an object that is still attached are disposed, even with `dispose: false`. Installing the plugin again mounts a new canvas.

## The three entry

`@gwenjs/renderer-three/three` is `export * from "three"` at the pinned version of the plugin. Import three.js from there, so the game and the plugin use one copy. Addons (`three/addons/...`) are not re-exported.

three.js is large. The size of the plugin bundle is measured with `node scripts/measure-bundle.mjs` and recorded in `bundle-budget.json`; the test `pnpm test:bundle` fails when the bundle goes over the recorded budget.
