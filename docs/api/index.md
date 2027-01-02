# API

```ts
import { ThreeRendererPlugin, useThree } from "@gwenjs/renderer-three";
```

The `./module` entry holds the build-time module, and `./three` re-exports `three`.

## ThreeRendererPlugin

`ThreeRendererPlugin(options?: ThreeRendererOptions): GwenPlugin`

Registers one canvas layer on the render host and provides the `renderer:three` service. It requires the services `layerManager`, `transform:2d` and `transform:3d`. Without the render host `engine.use` rejects with a plugin dependency error that names `layerManager`.

A surface renderer owns one world layer: `layers` with two world layers rejects the install with `RENDERER:SURFACE_INVALID`.

## useThree

`useThree<T extends Object3D = Object3D>(options?: ThreeActorOptions<T>): ThreeActorHandle<T>`

Binds the actor being set up to one three.js object. `T` is the type of that object (default `Object3D`): `useThree<Mesh>()` types `handle.object` and the `pose` callback as a `Mesh`. Call it synchronously in a `defineActor` factory. It tracks the pose of the entity. When the actor is destroyed, it detaches the object and disposes its geometries, materials and material textures that no other attached object uses; with `dispose: false` it only detaches. While its `keepAlive` scene sleeps, the group of the object is hidden. Outside an actor it throws `CORE:OUTSIDE_ACTOR_CONTEXT` naming `useThree`; with no `ThreeRendererPlugin` installed it throws `CORE:PLUGIN_NOT_FOUND` naming `renderer:three`.

## useThreeObject

`useThreeObject<T extends Object3D>(object: T, options?: ThreeObjectOptions): ThreeObjectHandle<T>`

Puts one object that is not an actor (a light, a static mesh) in the scene for the life of the calling scope: a scene factory, `onEnter`, an actor or a system. When that scope ends the object leaves the scene and its geometries, materials and material textures that nobody else uses are disposed. While a `keepAlive` scene sleeps, its objects are out of the scene and are not disposed; they come back when the scene is entered again. Outside a scope it throws `CORE:OUTSIDE_CLEANUP_CONTEXT` naming `useThreeObject`, before the object is added. Opt-in: a game that does not import it carries none of it.

## ThreeObjectOptions

| Member | Type | Meaning |
|---|---|---|
| `dispose` | `boolean` | Default `true`: at scope end, dispose the resources nobody else uses. `false`: the object only leaves the scene. |

## ThreeObjectHandle

| Member | Behaviour |
|---|---|
| `object` | The object given to `useThreeObject` (type `T`). |
| `remove()` | Takes the object out of the scene. Nothing is disposed, then or at scope end. |
| `dispose()` | Takes the object out of the scene and disposes the resources nobody else uses. A second call, or `remove()` after it, does nothing. |

## ThreeActorOptions

| Member | Type | Meaning |
|---|---|---|
| `pose` | `"transform3d" \| "transform2d" \| ((anchor: Object3D, object: T) => void)` | Where the pose of the object comes from. Default `"transform3d"`. A function receives the group to pose and the object, and places the group. See [poses](../guide/poses.md). |
| `dispose` | `boolean` | Default `true`: when the actor is destroyed, the resources of the object are disposed once no other attached object uses them. `false`: the object is only detached. |

## ThreeActorHandle

| Member | Behaviour |
|---|---|
| `attach(object: T)` | Puts the object in a group of the scene and starts posing the group. The local transform of the object stays an offset from the pose. Replaces the previous object of the handle. Throws [`RENDERER_THREE:OBJECT_ALREADY_ATTACHED`](./errors.md#renderer-three-object-already-attached) when another handle holds the object. |
| `detach()` | Removes the object and its group from the scene without disposing the object, and stops posing it. The local transform of the object is left as it is. |
| `dispose()` | Detaches the object, then disposes its geometries, materials and material textures that no other attached object uses. A second call does nothing. |
| `object` | The attached object itself (type `T`), not its group, or `null`. |

## ThreeRendererService

The service provided under `renderer:three`. Read it with `useService("renderer:three")` or `engine.inject("renderer:three")`.

| Member | Behaviour |
|---|---|
| `name` | `"renderer:three"`. |
| `scene` | The three.js `Scene`, from the moment the plugin is installed. |
| `bind(entity, pose?)` | Binds an entity to one object and returns a `ThreeActorHandle`. `useThree()` calls it for the current actor; call it yourself from a system that has an entity id and no actor. |
| `resources` | The use counts of the geometries, materials and material textures of the attached objects: `retain(root)` and `release(root, dispose)`. A resource is disposed when its last user releases it with `dispose` true; a resource that was never retained is left alone. |
| `getLayerElement(name)` | The canvas of the layer. Throws [`RENDERER_THREE:NOT_MOUNTED`](./errors.md#renderer-three-not-mounted) while the renderer is not mounted, and `RENDERER:UNKNOWN_LAYER` for another name. |

The service also implements the surface contract of the render host (`mount`, `unmount`, `resize`, `renderViews`).

```ts
import type { GwenEngine } from "@gwenjs/core";

export function sceneOf(engine: GwenEngine) {
  return engine.inject("renderer:three").scene;
}
```

## ThreeRendererOptions

| Option | Type | Default |
|---|---|---|
| `layer` | `string` | `"world"` |
| `order` | `number` | `0` |
| `layers` | `Record<string, LayerDef>` | one world layer named `layer` |
| `antialias` | `boolean` | `false` |
| `clearColor` | `number` | `0x000000` |
| `createRenderer` | `(canvas: HTMLCanvasElement) => RendererLike` | a `WebGLRenderer` on the canvas |

`createRenderer` is a function, so it cannot come from `gwen.config.ts`.

## ThreeRendererModuleOptions

The serialisable subset of the options: `layer`, `order`, `antialias` and `clearColor`. It types the argument of `rendererThree({ ... })` in `modules` of `gwen.config.ts`.

## ThreeRendererProvides

The declaration merged into `GwenProvides`: `{ "renderer:three": ThreeRendererService }`.

## RendererLike

The subset of `WebGLRenderer` the plugin calls: `setPixelRatio`, `setSize`, `setViewport`, `setScissor`, `setScissorTest`, `setClearColor`, `clear`, `render`, `dispose` and `forceContextLoss`. A test implements it with a stub.

## RendererThreeErrorCodes

The three codes: `RENDERER_THREE:WEBGL_UNAVAILABLE`, `RENDERER_THREE:NOT_MOUNTED` and `RENDERER_THREE:OBJECT_ALREADY_ATTACHED`. See [errors](./errors.md).

## RendererThreeErrorCode

The union of the three values of `RendererThreeErrorCodes`.

## GwenRendererThreeError

The class of every error of the plugin. Its `docsUrl` points at the anchor of its code on [the errors page](./errors.md).

## The visual entry {#the-visual-entry}

`@gwenjs/renderer-three/visual` draws the boxes and the pictures of a 2D game: `useBox(look)` and `useImage(look)`, called in the factory of an actor. Outside of one they throw `CORE:OUTSIDE_ACTOR_CONTEXT` with their name. In development, a colour that is not `#rgb` or `#rrggbb` throws `RENDERER:COLOR_INVALID`, and a wrong number throws `RENDERER:LOOK_INVALID`, at the call and in `set`: `NaN` or an infinite value in any field, a side of `frame` or `repeat` that is not over 0, and a negative `w` or `h` of a picture, which `flipX` and `flipY` mirror. After a `set` that throws, the look is drawn as before. A `w` or `h` of 0 draws nothing, with no message, and a negative side of a box is drawn on the other side of its anchor. The entry also exports [`preloadImage`](#the-pictures) and the types `AssetRef`, `BoxLook`, `HexColor`, `ImageLook`, `VisualHandle` and `VisualStyle`.

```ts
import { defineActor, useTransform } from "@gwenjs/core/actor";
import { useBox } from "@gwenjs/renderer-three/visual";

export const Crate = defineActor("Crate", () => {
  useTransform();
  const body = useBox({ w: 40, h: 20, color: "#c5a", anchor: [0.5, 1] });
  return { hit: () => body.set({ color: "#f00" }) };
});
```

A box or a picture follows the actor: place, rotation and scale. With no transform it stands at (0, 0). `order` is any number, 0 by default: higher is in front, and for equal orders the look made last is in front. A look is not drawn while the scene of its actor sleeps, while its actor waits in its pool, nor while the game pauses its actor. A modal scene alone does not hide it.

- `round: true` draws the ellipse of the box.
- A viewport with no active camera is drawn as from a camera at (0, 0) and zoom 1.
- All the looks of one order are one mesh. It costs one draw call, and one more at each change between boxes and pictures, or from one file to another. Use few different orders, and put the pictures drawn together in one file.
- To draw your own object between two orders, set its `renderOrder`, and `transparent: true` on its material. An opaque object is always behind the looks.
- In a 2D view y goes down, so three.js sees the back of your faces: use `side: DoubleSide`.

### The pictures {#the-pictures}

`useImage({ image, frame, repeat, flipX, flipY, tint, pixelated })` draws a file, or the part `frame` of it.

- With no `w` and no `h`, one unit is one pixel of the part. With one of them, the other keeps the ratio. `set({ frame })` computes again a side that you never gave.
- `repeat: [w, h]` fills the box with copies of the part, each of this size. The first one is at the top left of the box, and the last ones are cut at its edges. A side of the box that you do not give is that side of one copy.
- With a side of zero or less, for the box, the part or a copy, nothing is drawn. In development, only a `w` or an `h` of 0 is taken: the other ones throw.
- `flipX` and `flipY` mirror the whole box, copies included, and do not move it.
- `tint` multiplies the values of the file, as CSS does. `undefined` takes it off.
- A part never takes the colour of the part beside it in the file. The filter is linear; `pixelated: true` keeps hard pixels, for the life of the look. When neither the picture nor its flat camera turns, each column and each row of the screen shows one column and one row of the file. With a perspective, or when your game draws the scene itself in the middle of a view, a few pixels of a large picture can show the next one.
- Nothing is drawn before the file is there, nor after `set({ image })` to a file that is not there yet. When it comes, the picture has the look of that moment.
- A file that does not load draws nothing and comes on `engine.errors` with `RENDERER:IMAGE_LOAD_FAILED`, once for each load, whatever the number of actors. The look stays empty until you give it another file. An actor made later loads the file again: if it fails again, the error comes again.
- A file of another origin needs `Access-Control-Allow-Origin` from its server.

`preloadImage(image)` loads the file before a look asks for it, and rejects with the same code. Call it where the engine is active: in the `onPreload` of a scene, which waits for it, or in a system or a plugin. Each file is one texture, freed when the engine stops. The looks, the maps and the scenery share it. An SVG is as sharp as its file when it is drawn larger, or on a dense screen. Its texture doubles while the screen asks for it and its longer side stays at 1024 pixels or less. That memory comes back 120 pictures of the game after the last one that draws the file goes, as soon as another SVG needs the place, or when the engine stops. All the SVG of a game take 64 MiB more at most on the graphics card. Above these limits an SVG is soft: for a very large one, write the size you want in the file, and give `w` and `h` to the look. With `pixelated`, it keeps the pixels of its file. An address that does not say its kind, such as `/badge.php`, works too when the server says `image/svg+xml`, but not in Safari: there, such an SVG is soft. In every browser, an SVG is soft when its address ends as a bitmap does, such as `.png`.

## The backdrop entry {#the-backdrop-entry}

`@gwenjs/renderer-three/backdrop` draws the level: `useTiles({ grid, image })` draws a map of tiles, and `useScenery({ image })` one picture, like a sky or a hill. Call them in a scene, a system or an actor: anywhere else in your game they throw an error with their name. A map or a picture stands in the world: it does not follow the actor that made it. It leaves with its owner, and is hidden while its owner sleeps or waits in a pool.

```ts
import { defineScene, onPreload } from "@gwenjs/core/scene";
import { useScenery, useTiles } from "@gwenjs/renderer-three/backdrop";
import { preloadImage } from "@gwenjs/renderer-three/visual";
import type { AssetRef } from "@gwenjs/renderer-three/visual";

/** Tiles of 16 by 16 pixels, side by side. */
const sheet: AssetRef<"image"> = { kind: "image", key: "tiles", url: "/tiles.png" };
const hills: AssetRef<"image"> = { kind: "image", key: "hills", url: "/hills.png" };
/** Row after row. 0 is no tile, 1 is the first tile of the picture. */
const grid = { tiles: [0, 0, 0, 2, 1, 1, 1, 1], mapWidthTiles: 4, mapHeightTiles: 2 };

export const Meadow = defineScene("meadow", () => {
  onPreload(() => preloadImage(sheet));
  useScenery({ image: hills, repeat: "x", parallax: [0.5, 1], order: -1 });
  useTiles({ grid, image: sheet, at: [-32, 0], pixelated: true });
});
```

- `at` is the top left corner, in world units. `grid` is read at the call. The object given to `buildTilemapPhysicsChunks` of `@gwenjs/physics2d` is a `grid`: give the same place to `at` and to the `origin` of the collisions.
- A picture of scenery has the size of its file, one unit for one pixel. `repeat` draws it again and again, without end: on `"x"`, on `"y"` or on `"both"`.
- An SVG is as sharp as its file here too, within the limits of [the visual entry](#the-visual-entry). One with a side over 512 pixels does not grow, and scenery has no `w` and no `h`: on a dense screen, draw a large sky with `useImage`, from a file of more pixels.
- `parallax: [0.5, 0.5]` moves half as fast as the camera, and `[0, 0]` stays on the screen. To align a layer with the level when the camera is at `c`: `at = -c * (1 - parallax)`.
- `front: true` draws it in front of every look of [the visual entry](#the-visual-entry), and not behind them. `order` is among the maps and the scenery of the same side.
- `set` changes `at`, `parallax`, `order`, `opacity` and `visible`. Nothing is drawn before the picture is there; what `set` gave before is kept.
- A map is one draw call, whatever its size, and so is a picture with `repeat`. An opaque object of your game is drawn before all of them: with no `transparent: true` on its material, it is behind them all.
- In development, a wrong map throws [`RENDERER:TILES_INVALID`](./errors.md), or sends it once to `engine.errors` when its picture shows the fault. In production the wrong tiles are empty. A map holds as many tiles as the square of the largest side of a texture: 4 million on any card. Above it, nothing is drawn and `RENDERER:TILES_INVALID` comes on `engine.errors`, in production too.
- `pixelated: true` keeps hard pixels. With a flat camera that does not turn, each column and each row of the screen shows one column and one row of the picture. This is measured at the zooms 1.5, 2.3 and 2.5, with a camera at a multiple of 1/8 or 1/10 of a unit, and with one on whole units up to 263,000 units from `(0, 0)` for a map and 1,000,000 for a picture with `repeat`. At any other place a column can be cut in two, but it is rare: 1 view of 360.

## Module

`@gwenjs/renderer-three/module` exports the module as `default`. `rendererThree({ ... })` in `modules` of `gwen.config.ts` adds `ThreeRendererPlugin` to the app with those options, and auto-imports `useThree` and `useThreeObject`. It also implements `#gwen/visual` with [the visual entry](#the-visual-entry) and `#gwen/backdrop` with [the backdrop entry](#the-backdrop-entry): see [2D game on three.js](./../guide/2d-game.md).
