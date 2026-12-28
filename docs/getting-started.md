# Getting started

```sh
gwen add renderer-three
```

Add the module to `gwen.config.ts`: import it from `@gwenjs/renderer-three/module` and call it in `modules`. The options are the argument of the call, and are optional.

```ts
import { defineConfig } from "@gwenjs/app";
import rendererThree from "@gwenjs/renderer-three/module";

export default defineConfig({
  modules: [rendererThree({ antialias: true, clearColor: 0x101820 })],
});
```

| Option | Default | Meaning |
|---|---|---|
| `layer` | `"world"` | Name of the layer. The canvas is tagged `renderer:three:<layer>`. |
| `order` | `0` | Z-order of the layer among the other renderers of the page. |
| `antialias` | `false` | Passed to the `WebGLRenderer`. |
| `clearColor` | `0x000000` | Colour of the canvas when it is cleared. |

## What the plugin needs

The plugin requires three engine services: `layerManager` (the render host, installed by the GWEN app), `transform:2d` and `transform:3d` (provided by the core). It draws what the active cameras see, so the game needs a camera that writes a state for a viewport. With no active camera the canvas is cleared and nothing is drawn, unless the game draws with `useBox` or `useImage`: see [canvas and lifecycle](./guide/lifecycle.md).

## Attach a mesh to an actor

`useThree()` binds the actor being set up to one three.js object. The object follows the transform of the actor, and keeps its own local `position`, `rotation` and `scale` as an offset from it.

```ts
import { defineActor, definePrefab, useTransform3D } from "@gwenjs/core/actor";
import { useThree } from "@gwenjs/renderer-three";
import { BoxGeometry, Mesh, MeshNormalMaterial } from "@gwenjs/renderer-three/three";

export const Crate = defineActor("Crate", definePrefab([]), () => {
  const transform = useTransform3D();
  const three = useThree();
  three.attach(new Mesh(new BoxGeometry(1, 1, 1), new MeshNormalMaterial()));
  return { transform };
});
```

In a GWEN project `useThree` is auto-imported by the module, so the import is optional there. `@gwenjs/renderer-three/three` re-exports `three` at the version the plugin was measured with: use it so the game and the plugin share one copy.

The default pose is `transform3d`: the actor must call `useTransform3D()`. An actor with a 2D node uses `useThree({ pose: "transform2d" })`. See [poses](./guide/poses.md).

## Lights

A light is an `Object3D`: attach it to an actor like a mesh. An actor with no transform node leaves the object where you put it, so set its `position` yourself.

```ts
import { defineActor, definePrefab } from "@gwenjs/core/actor";
import { useThree } from "@gwenjs/renderer-three";
import { DirectionalLight } from "@gwenjs/renderer-three/three";

export const Lights = defineActor("Lights", definePrefab([]), () => {
  const sun = new DirectionalLight(0xffffff, 2);
  sun.position.set(5, 10, 7);
  useThree().attach(sun);
  return {};
});
```

Everything under the scene of the renderer is disposed when the engine stops. See [canvas and lifecycle](./guide/lifecycle.md).
