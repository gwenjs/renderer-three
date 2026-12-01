# Poses

Une pose décide comment un objet attaché suit son acteur. Vous la choisissez avec l'option `pose` de `useThree`. Le renderer écrit la pose sur l'objet attaché une fois par rendu, avant de dessiner : un objet est donc posé même quand aucune caméra n'est active.

| `pose` | Lue depuis | Écrite sur l'objet |
|---|---|---|
| `"transform3d"` (défaut) | le service `transform:3d` | `position`, `quaternion` et les trois axes de `scale` |
| `"transform2d"` | le service `transform:2d` | `position` en `(x, y, 0)`, `rotation` en `(0, 0, angle)` en radians, `scale` en `(sx, sy, 1)` |
| une fonction | votre code | ce que la fonction écrit |

## transform3d

L'acteur a besoin d'un nœud 3D : appelez `useTransform3D()` dans sa fabrique.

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

Utilisez-la pour un jeu 2D qui dessine des objets three.js, ou pour un acteur qui n'a que `useTransform()`.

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

## Une fonction

Une fonction remplace la pose de transformation. Elle s'exécute une fois par rendu pour chaque objet attaché, avec cet objet, et écrit ce qu'elle veut.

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

Avec une fonction, l'acteur n'a besoin d'aucun nœud de transformation.

## Interpolation et décalage d'un pas

Quand `physicsHz` est supérieur à 0, les deux poses de transformation sont interpolées à `engine.frame.alpha` : position et échelle par une interpolation linéaire. La rotation `transform3d` utilise une interpolation linéaire normalisée sur l'arc le plus court, l'angle `transform2d` une interpolation linéaire sur l'arc le plus court. Avec `physicsHz` à 0, la dernière pose validée est utilisée.

La pose qu'un pas fixe enregistre n'inclut pas les écritures de l'`engine:update` de ce même pas. Ces écritures sont publiées au pas suivant : un objet peut donc montrer une pose en retard d'un pas. C'est le décalage d'un pas du cœur ; voir la section sur l'interpolation des essentiels du moteur dans les docs GWEN.

## Un acteur sans nœud reste immobile

Si l'entité n'a pas de nœud du type que la pose lit, la lecture est fausse et le renderer laisse l'objet là où il est. Aucune erreur n'est levée et rien n'est journalisé. Quand un objet ne bouge pas, vérifiez que l'acteur appelle `useTransform3D()` pour `"transform3d"`, ou `useTransform()` pour `"transform2d"`.

## Unités et parents

La pose est la pose monde GWEN du nœud, écrite sur l'objet attaché, et l'objet est un enfant de la racine de la scène. Pour décaler un mesh par rapport à son acteur, attachez un `Group` et placez le mesh dedans : le mesh garde sa position locale dans le groupe.

## Attacher, détacher et un objet par acteur

- `attach(object)` ajoute l'objet à la scène. Attacher un autre objet au même handle retire le premier.
- `detach()` retire l'objet de la scène. Il ne le libère pas : vous pouvez le rattacher.
- Détruire l'acteur détache son objet de la même façon.
- Un objet appartient à un seul acteur. Le rattacher à un deuxième acteur lève [`RENDERER_THREE:OBJECT_ALREADY_ATTACHED`](../api/errors.md#renderer-three-object-already-attached) ; détachez-le d'abord du premier.
- `useThree()` ne fonctionne que pendant la construction d'un acteur. Ailleurs, il lève `CORE:OUTSIDE_ACTOR_CONTEXT` qui nomme `useThree`.
