# Jeu 2D sur three.js

Un jeu 2D dessine ses boîtes avec `useBox`. Le module de ce paquet le donne sur three.js :

```ts
import { defineConfig } from "@gwenjs/app";
import rendererThree from "@gwenjs/renderer-three/module";

export default defineConfig({
  modules: [rendererThree({ clearColor: 0x87ceeb })],
  contracts: { visual: "@gwenjs/renderer-three" },
});
```

Le build relie `#gwen/visual` à ce paquet. `contracts` n'est nécessaire que si un autre module du projet, comme `@gwenjs/renderer-html`, implémente aussi l'entrée. Un kit ou un jeu qui importe `useBox` depuis `#gwen/visual` change donc de renderer avec cette seule ligne, et les textes peuvent rester en HTML.

## Dessiner un acteur

L'import ci-dessous nomme le renderer. Un kit importe `useBox` depuis `#gwen/visual`.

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

y descend, une unité vaut un pixel CSS au zoom 1, et l'ancre est le point de la boîte posé sur l'acteur. Voir [l'entrée visual](./../api/index.md#l-entree-visual).

## La caméra

Sans caméra, (0, 0) est le milieu de l'écran au zoom 1. Pour suivre un acteur, ajoutez `@gwenjs/camera2d` : sa caméra voit 1 000 unités devant et derrière les acteurs, donc un objet profond n'est pas coupé.

## Votre objet entre deux ordres

La scène de three.js est ouverte. Donnez à votre objet le `renderOrder` de sa place parmi les boîtes, un matériau `transparent`, et les deux faces : dans une vue 2D, three.js voit le dos des faces.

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

## Le coût

Toutes les boîtes d'un même ordre sont un seul appel de dessin, quel que soit leur nombre. Un ordre par boîte coûterait un appel de dessin par boîte : gardez peu d'ordres, et laissez l'ordre de création faire le reste.
