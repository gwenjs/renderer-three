# Poses

Une pose décide comment un objet attaché suit son acteur. Vous la choisissez avec l'option `pose` de `useThree`. Le renderer place l'objet attaché dans un groupe de la scène et écrit la pose sur ce groupe une fois par rendu, avant de dessiner : un objet est donc posé même quand aucune caméra n'est active. L'objet lui-même n'est jamais écrit.

| `pose` | Lue depuis | Écrite sur le groupe de l'objet, jamais sur l'objet |
|---|---|---|
| `"transform3d"` (défaut) | le service `transform:3d` | `position`, `quaternion` et les trois axes de `scale` |
| `"transform2d"` | le service `transform:2d` | `position` en `(x, y, 0)`, `rotation` en `(0, 0, angle)` en radians, `scale` en `(sx, sy, 1)` |
| une fonction | votre code | ce que la fonction écrit sur le groupe qu'elle reçoit |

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

Une fonction remplace la pose de transformation. Elle s'exécute une fois par rendu pour chaque objet attaché, avec `(anchor, object)` : `anchor` est le groupe à poser et `object` est votre objet attaché. Écrivez sur `anchor`, comme les poses intégrées : l'objet garde sa transformation locale comme décalage. Écrivez `useThree<Mesh>({ pose: (anchor, mesh) => … })` pour obtenir `object` typé `Mesh`.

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

Avec une fonction, l'acteur n'a besoin d'aucun nœud de transformation.

## Interpolation et décalage d'un pas

Quand `physicsHz` est supérieur à 0, les deux poses de transformation sont interpolées à `engine.frame.alpha` : position et échelle par une interpolation linéaire. La rotation `transform3d` utilise une interpolation linéaire normalisée sur l'arc le plus court, l'angle `transform2d` une interpolation linéaire sur l'arc le plus court. Avec `physicsHz` à 0, la dernière pose validée est utilisée.

La pose qu'un pas fixe enregistre n'inclut pas les écritures de l'`engine:update` de ce même pas. Ces écritures sont publiées au pas suivant : un objet peut donc montrer une pose en retard d'un pas. C'est le décalage d'un pas du cœur ; voir la section sur l'interpolation des essentiels du moteur dans les docs GWEN.

## Quand un nouvel objet est dessiné pour la première fois

Un acteur créé dans le `onEnter` d'une scène est dessiné à sa place dès la première image de cette scène. C'est vrai pour chaque scène : la première, les suivantes et un overlay.

Un acteur créé pendant que la scène joue a une place tout de suite, mais sa pose est enregistrée par le pas fixe suivant (l'image suivante quand `physicsHz` vaut 0). Jusqu'à cette première pose, le renderer garde le groupe de l'objet hors de la scène : l'objet n'est pas dessiné, puis il est dessiné à la place de son acteur.

- Le renderer n'écrit jamais `visible` sur votre objet. Un objet que vous avez caché avec `visible = false` reste caché quand sa pose arrive.
- Pendant que la simulation est retenue (un overlay modal, `holdSimulation`), un objet créé après le `onEnter` de sa scène est caché jusqu'à sa pose, là aussi. La pose arrive à l'image suivante. L'objet est alors dessiné à la place de son acteur jusqu'à la fin de la pause, même si son transform bouge.
- Une pose en fonction n'attend pas : l'objet est dessiné dès la première image, là où la fonction le met.

## Un acteur sans nœud reste immobile

Si l'entité n'a pas de nœud du type que la pose lit, aucune pose ne viendra jamais. Le renderer n'attend pas : l'objet est dessiné dès la première image, et il reste là où il est. Aucune erreur n'est levée et rien n'est journalisé. Quand un objet ne bouge pas, vérifiez que l'acteur appelle `useTransform3D()` pour `"transform3d"`, ou `useTransform()` pour `"transform2d"`.

## Unités et parents

La pose est la pose monde GWEN du nœud. Le renderer l'écrit sur un groupe enfant de la racine de la scène, et votre objet est le seul enfant de ce groupe. La `position`, la `rotation` et la `scale` locales de votre objet sont donc un décalage dans l'espace de l'acteur, et le renderer ne les écrase jamais. L'échelle de l'entité met aussi le décalage à l'échelle.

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

La dalle est dessinée 0,5 sous l'entité dans l'espace de l'acteur : elle suit l'entité, tourne et change d'échelle avec elle.

## Attacher, détacher et un objet par acteur

- `attach(object)` place l'objet dans un groupe et ajoute ce groupe à la scène : `object.parent` est donc ce groupe, pas la scène. Le groupe est hors de la scène tant qu'il attend sa première pose. Attacher un autre objet au même handle retire le premier.
- `detach()` retire l'objet et son groupe de la scène. Il ne libère pas l'objet et ne change pas sa transformation locale : vous pouvez le rattacher.
- Détruire l'acteur détache son objet et libère ses géométries, matériaux et textures de matériau, dès qu'aucun autre objet attaché ne les utilise. `useThree({ dispose: false })` ne fait que détacher. `dispose()` fait la même chose à tout moment.
- Un objet appartient à un seul acteur. Le rattacher à un deuxième acteur lève [`RENDERER_THREE:OBJECT_ALREADY_ATTACHED`](../api/errors.md#renderer-three-object-already-attached) ; détachez-le d'abord du premier.
- `useThree()` ne fonctionne que pendant la construction d'un acteur. Ailleurs, il lève `CORE:OUTSIDE_ACTOR_CONTEXT` qui nomme `useThree`.
