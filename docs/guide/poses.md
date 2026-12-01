# Poses

A pose is how an attached object follows its actor. You choose it with the `pose` option of `useThree`. The renderer writes the pose onto the attached object once per render, before it draws, so an object is posed even while no camera is active.

| `pose` | Read from | Written on the object |
|---|---|---|
| `"transform3d"` (default) | the `transform:3d` service | `position`, `quaternion` and the three axes of `scale` |
| `"transform2d"` | the `transform:2d` service | `position` as `(x, y, 0)`, `rotation` as `(0, 0, angle)` in radians, `scale` as `(sx, sy, 1)` |
| a function | your code | whatever the function writes |

## transform3d

The actor needs a 3D node: call `useTransform3D()` in its factory.

```ts
import { defineActor, definePrefab, useTransform3D } from "@gwenjs/core/actor";
import { onUpdate } from "@gwenjs/core/system";
import { useThree } from "@gwenjs/renderer-three";
import { Mesh, SphereGeometry, MeshNormalMaterial } from "@gwenjs/renderer-three/three";

export const Ball = defineActor("Ball", definePrefab([]), () => {
  const transform = useTransform3D();
  useThree().attach(new Mesh(new SphereGeometry(0.5), new MeshNormalMaterial()));
  let frame = 0;
  onUpdate(() => {
    frame += 1;
    transform.setPosition(0, Math.sin(frame / 30), 0);
  });
  return { transform };
});
```

## transform2d

Use it for a 2D game that draws three.js objects, or for an actor that has only `useTransform()`.

```ts
import { defineActor, definePrefab, useTransform } from "@gwenjs/core/actor";
import { useThree } from "@gwenjs/renderer-three";
import { Mesh, PlaneGeometry, MeshBasicMaterial } from "@gwenjs/renderer-three/three";

export const Card = defineActor("Card", definePrefab([]), () => {
  const transform = useTransform();
  useThree({ pose: "transform2d" }).attach(
    new Mesh(new PlaneGeometry(1, 1.4), new MeshBasicMaterial({ color: 0xffcc00 })),
  );
  return { transform };
});
```

## A callback

A function replaces the transform pose. It runs once per render for each attached object, with that object, and writes what it wants.

```ts
import { defineActor, definePrefab } from "@gwenjs/core/actor";
import { useThree } from "@gwenjs/renderer-three";
import { Mesh, TorusGeometry, MeshNormalMaterial } from "@gwenjs/renderer-three/three";

export const Ring = defineActor("Ring", definePrefab([]), () => {
  let angle = 0;
  useThree({
    pose: (object) => {
      angle += 0.02;
      object.rotation.y = angle;
    },
  }).attach(new Mesh(new TorusGeometry(1, 0.2), new MeshNormalMaterial()));
  return {};
});
```

The actor needs no transform node with a callback.

## Interpolation and the one-step lag

When `physicsHz` is above 0, both transform poses are interpolated at `engine.frame.alpha`: position and scale with a lerp. The `transform3d` rotation uses a normalised lerp on the shorter arc, the `transform2d` angle a lerp on the shorter arc. With `physicsHz` at 0 the latest committed pose is used.

The pose that a fixed step stores does not include the writes of the `engine:update` of that same step. Those writes are published on the next step, so an object can show a pose one step late. This is the one-step lag of the core; see the interpolation section of the engine essentials in the GWEN docs.

## An actor with no node stays still

If the entity has no node of the kind the pose reads, the read is false and the renderer leaves the object where it is. No error is thrown and nothing is logged. When an object does not move, check that the actor calls `useTransform3D()` for `"transform3d"`, or `useTransform()` for `"transform2d"`.

## Units and parents

The pose is the GWEN world pose of the node, written on the attached object, and the object is a child of the scene root. To offset a mesh from its actor, attach a `Group` and put the mesh inside it: the mesh keeps its local position inside the group.

## Attach, detach and one object per actor

- `attach(object)` adds the object to the scene. Attaching another object to the same handle removes the first one.
- `detach()` removes the object from the scene. It does not dispose it, so you can attach it again.
- Destroying the actor detaches its object the same way.
- One object belongs to one actor. Attaching it to a second actor throws [`RENDERER_THREE:OBJECT_ALREADY_ATTACHED`](../api/errors.md#renderer-three-object-already-attached); detach it from the first one before.
- `useThree()` works only while an actor is being set up. Anywhere else it throws `CORE:OUTSIDE_ACTOR_CONTEXT` naming `useThree`.
