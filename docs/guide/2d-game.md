# 2D game on three.js

A 2D game draws its boxes with `useBox`. The module of this package gives it on three.js. Here the texts stay on HTML, with `@gwenjs/renderer-html`:

```ts
import { defineConfig } from "@gwenjs/app";
import rendererHtml from "@gwenjs/renderer-html/module";
import rendererThree from "@gwenjs/renderer-three/module";

export default defineConfig({
  modules: [
    rendererThree({ clearColor: 0x87ceeb }),
    rendererHtml({ layers: { main: { order: 1 } } }),
  ],
  contracts: { visual: "@gwenjs/renderer-three" },
});
```

The build links `#gwen/visual` to this package. A kit or a game that imports `useBox` from `#gwen/visual` changes renderer here, not in its actors. With both renderers, two lines are needed:

- `contracts`: both implement the entry, so the game chooses.
- `order: 1`: both have a layer of order 0, and two layers of the same order stop the start with `RENDERER:LAYER_ORDER_CONFLICT`. The HTML goes in front of the canvas.

A game with this renderer alone needs neither.

`useImage` and `preloadImage` are not in this renderer yet: a game does not build when one of its files, or of its packages, imports them.

## Draw an actor

The import below names the renderer. A kit imports `useBox` from `#gwen/visual`.

```ts
import { defineActor, useTransform } from "@gwenjs/core/actor";
import { useBox } from "@gwenjs/renderer-three/visual";

export const Hero = defineActor("Hero", () => {
  const transform = useTransform();
  const body = useBox({ w: 16, h: 24, color: "#c5a", anchor: [0.5, 1] });
  useBox({ w: 4, h: 4, color: "#fff", anchor: [0.5, 5], order: 1 });
  return { transform, hit: () => body.set({ color: "#f00" }) };
});
```

y goes down, one unit is one CSS pixel at zoom 1, and the anchor is the point of the box put on the actor. See [the visual entry](./../api/index.md#the-visual-entry).

## The camera

With no camera, (0, 0) is the middle of the screen at zoom 1. To follow an actor, add `@gwenjs/camera2d`: its camera sees 1,000 units in front of and behind the actors, so a deep object is not cut.

## Your own object between two orders

The scene of three.js is open. Give your object the `renderOrder` of its place among the boxes, a `transparent` material, and both sides: in a 2D view three.js sees the back of the faces.

```ts
import { defineActor, useTransform } from "@gwenjs/core/actor";
import { useThree } from "@gwenjs/renderer-three";
import { CircleGeometry, DoubleSide, Mesh, MeshBasicMaterial } from "@gwenjs/renderer-three/three";

export const Halo = defineActor("Halo", () => {
  const transform = useTransform();
  const material = new MeshBasicMaterial({ color: 0xffee88, transparent: true, side: DoubleSide });
  const disc = new Mesh(new CircleGeometry(20), material);
  // In front of the boxes of order 0, behind those of order 1.
  disc.renderOrder = 0.5;
  useThree({ pose: "transform2d" }).attach(disc);
  return { transform };
});
```

## Cost

All the boxes of one order are one draw call, whatever their number. One order for each box would cost one draw call for each: keep a few orders, and let the order of creation do the rest.
