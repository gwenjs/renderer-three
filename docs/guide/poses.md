# Poses

A pose is how an attached object follows its actor. You choose it with the `pose` option of `useThree`. The renderer puts the attached object in a group of the scene and writes the pose on that group once per render, before it draws, so an object is posed even while no camera is active. The object itself is never written.

| `pose` | Read from | Written on the group of the object, never on the object |
|---|---|---|
| `"transform3d"` (default) | the `transform:3d` service | `position`, `quaternion` and the three axes of `scale` |
| `"transform2d"` | the `transform:2d` service | `position` as `(x, y, 0)`, `rotation` as `(0, 0, angle)` in radians, `scale` as `(sx, sy, 1)` |
| a function | your code | whatever the function writes on the group it receives |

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

A function replaces the transform pose. It runs once per render for each attached object, with `(anchor, object)`: `anchor` is the group to pose and `object` is your attached object. Write on `anchor`, as the built-in poses do: the object keeps its local transform as an offset. Write `useThree<Mesh>({ pose: (anchor, mesh) => … })` to get `object` typed as a `Mesh`.

```ts
import { defineActor, definePrefab } from "@gwenjs/core/actor";
import { useThree } from "@gwenjs/renderer-three";
import { Mesh, TorusGeometry, MeshNormalMaterial } from "@gwenjs/renderer-three/three";

export const Ring = defineActor("Ring", definePrefab([]), () => {
  let angle = 0;
  useThree({
    pose: (anchor) => {
      angle += 0.02;
      anchor.rotation.y = angle;
    },
  }).attach(new Mesh(new TorusGeometry(1, 0.2), new MeshNormalMaterial()));
  return {};
});
```

The actor needs no transform node with a callback.

## Interpolation and the one-step lag

When `physicsHz` is above 0, both transform poses are interpolated at `engine.frame.alpha`: position and scale with a lerp. The `transform3d` rotation uses a normalised lerp on the shorter arc, the `transform2d` angle a lerp on the shorter arc. With `physicsHz` at 0 the latest committed pose is used.

The pose that a fixed step stores does not include the writes of the `engine:update` of that same step. Those writes are published on the next step, so an object can show a pose one step late. This is the one-step lag of the core; see the interpolation section of the engine essentials in the GWEN docs.

## When a new object is first drawn

An actor made in the `onEnter` of a scene is drawn at its place from the first picture of that scene. This is true for every scene: the first one, the next ones and an overlay.

An actor made while the scene plays has a place at once, but its pose is stored by the next fixed step (the next frame when `physicsHz` is 0). Until this first pose the renderer keeps the group of the object out of the scene: the object is not drawn, then it is drawn at the place of its actor.

- The renderer never writes `visible` on your object. An object you hid with `visible = false` stays hidden when its pose comes.
- While the simulation is held (a modal overlay, `holdSimulation`), an object made after the `onEnter` of its scene is hidden until its pose too. The pose comes on the next picture. The object is then drawn at the place of its actor until the hold ends, even if its transform moves.
- A function pose does not wait: the object is drawn from the first picture, where the function puts it.

## An actor with no node stays still

If the entity has no node of the kind the pose reads, no pose will ever come. The renderer does not wait: the object is drawn from the first picture, and it stays where it is. No error is thrown and nothing is logged. When an object does not move, check that the actor calls `useTransform3D()` for `"transform3d"`, or `useTransform()` for `"transform2d"`.

## Units and parents

The pose is the GWEN world pose of the node. The renderer writes it on a group that is a child of the scene root, and your object is the only child of that group. The local `position`, `rotation` and `scale` of your object are therefore an offset in the space of the actor, and the renderer never overwrites them. The scale of the entity also scales the offset.

```ts
import { defineActor, definePrefab, useTransform3D } from "@gwenjs/core/actor";
import { useThree } from "@gwenjs/renderer-three";
import { BoxGeometry, Mesh, MeshNormalMaterial } from "@gwenjs/renderer-three/three";

export const Slab = defineActor("Slab", definePrefab([]), () => {
  const transform = useTransform3D();
  const slab = new Mesh(new BoxGeometry(4, 1, 4), new MeshNormalMaterial());
  slab.position.set(0, -0.5, 0);
  useThree().attach(slab);
  return { transform };
});
```

The slab is drawn 0.5 below the entity in the space of the actor: it moves, turns and scales with the entity.

## Attach, detach and one object per actor

- `attach(object)` puts the object in a group and adds the group to the scene, so `object.parent` is that group, not the scene. The group is out of the scene while it waits for its first pose. Attaching another object to the same handle removes the first one.
- `detach()` removes the object and its group from the scene. It neither disposes the object nor changes its local transform, so you can attach it again.
- Destroying the actor detaches its object and disposes its geometries, materials and material textures, once no other attached object uses them. `useThree({ dispose: false })` only detaches. `dispose()` does the same at any time.
- One object belongs to one actor. Attaching it to a second actor throws [`RENDERER_THREE:OBJECT_ALREADY_ATTACHED`](../api/errors.md#renderer-three-object-already-attached); detach it from the first one before.
- `useThree()` works only while an actor is being set up. Anywhere else it throws `CORE:OUTSIDE_ACTOR_CONTEXT` naming `useThree`.
