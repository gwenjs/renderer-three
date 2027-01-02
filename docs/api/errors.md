# Errors

Every error of `@gwenjs/renderer-three` is a `GwenRendererThreeError`. Its `code` starts with `RENDERER_THREE:` and its `docsUrl` points at the anchor of its code on this page. The hint of an error is written in a development build only.

## Codes

### RENDERER_THREE:WEBGL_UNAVAILABLE {#renderer-three-webgl-unavailable}

The browser cannot create a WebGL2 context. The three.js error is the `cause`. The error is reported on `engine.errors`, not thrown: the renderer is unregistered, no canvas is left, and the engine keeps running.

Run in a browser with WebGL2, or pass `createRenderer` in the plugin options for a headless test.

### RENDERER_THREE:NOT_MOUNTED {#renderer-three-not-mounted}

`ThreeRendererService.getLayerElement` was called while the renderer is not mounted: before the engine starts, after it stops, or when the mount failed.

Read the canvas while the engine runs with the plugin. If it does, the mount failed: a listener that you give to `engine.errors.on` before the start gets the cause.

### RENDERER_THREE:OBJECT_ALREADY_ATTACHED {#renderer-three-object-already-attached}

`ThreeActorHandle.attach` received an `Object3D` that another actor already holds. The message names the entity.

Attach one object per actor, or detach it from the other actor first.

## Other errors you can meet

| Code | When |
|---|---|
| `CORE:OUTSIDE_ACTOR_CONTEXT` | `useThree` was called outside an actor factory. |
| `CORE:PLUGIN_NOT_FOUND` | `useThree` was called and no plugin provides `renderer:three`. |
| `RENDERER:COLOR_INVALID` | In development, `useBox`, `useImage` or their `set` received a colour that is not `#rgb` or `#rrggbb`. |
| `RENDERER:IMAGE_LOAD_FAILED` | On `engine.errors`, or from `preloadImage`: the file of a picture does not load. |
| `RENDERER:LOOK_INVALID` | In development, `useBox`, `useImage` or their `set` received a wrong number. The message has the function, the field and the value. |
| `RENDERER:SURFACE_INVALID` | `layers` holds more than one world layer. |
| `RENDERER:TILES_INVALID` | `useTiles` got a wrong map, in development. On `engine.errors`: its picture shows the fault, or the map is too big for the graphics card, in production too. |
| `RENDERER:UNKNOWN_LAYER` | `getLayerElement` received a name that is not a layer. This renderer has one layer: `world`, or the name that you gave in the option `layer` or `layers`. In development, the hint gives its name. |

The namespaces `CORE:` and `RENDERER:` are documented on the errors page of the GWEN docs.
