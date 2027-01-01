# 2D game on three.js

A 2D game draws its boxes with `useBox` and its pictures with `useImage`. The module of this package gives them on three.js. Here the texts stay on HTML, with `@gwenjs/renderer-html`:

```ts
import { defineConfig } from "@gwenjs/app";
import rendererHtml from "@gwenjs/renderer-html/module";
import rendererThree from "@gwenjs/renderer-three/module";

export default defineConfig({
  modules: [rendererThree({ clearColor: 0x87ceeb }), rendererHtml()],
  contracts: { visual: "@gwenjs/renderer-three" },
});
```

The build links `#gwen/visual` to this package. A kit or a game that imports `useBox` or `useImage` from `#gwen/visual` changes renderer here, not in its actors. Both renderers implement the entry, so this import needs the choice in `contracts`: without it, it fails with `APP:CONFIG_INVALID`. A game where nothing imports the entry, or with this renderer alone, does not need the line.

The two modules start together with no option, the HTML over the scene. If you declare your own HTML layers, give none the order of the scene, 0 by default: the start stops with `RENDERER:LAYER_ORDER_CONFLICT`.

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

y goes down, one unit is one CSS pixel at zoom 1, and the anchor is the point of the box put on the actor. See [the visual entry](./../api/index.md#the-visual-entry). `#gwen/backdrop` is linked in the same way, for the tiles and the scenery of a level: see [the backdrop entry](./../api/index.md#the-backdrop-entry).

## Draw a picture

```ts
import { defineActor, useTransform } from "@gwenjs/core/actor";
import { defineScene, onPreload } from "@gwenjs/core/scene";
import { preloadImage, useImage } from "@gwenjs/renderer-three/visual";
import type { AssetRef } from "@gwenjs/renderer-three/visual";

/** A file of the `public` folder of the game. */
const sheet: AssetRef<"image"> = { kind: "image", key: "hero", url: "/hero.png" };

export const Knight = defineActor("Knight", () => {
  useTransform();
  const body = useImage({ image: sheet, frame: [0, 0, 16, 16], w: 32, pixelated: true });
  return { step: () => body.set({ frame: [16, 0, 16, 16] }) };
});

/** The scene waits for the picture before it starts. */
export const Level = defineScene("level", () => {
  onPreload(() => preloadImage(sheet));
});
```

Nothing is drawn before the file is there. With `preloadImage` in `onPreload`, the picture is there from the first frame of the scene. The rules of the sizes, of `repeat` and of the errors are in [the pictures](./../api/index.md#the-pictures).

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

All the boxes of one order are one draw call, whatever their number, and so are the pictures of one file. A picture between two boxes makes three. One order for each box would cost one draw call for each: keep a few orders, and let the order of creation do the rest.
