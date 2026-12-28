# Jeu 2D sur three.js

Un jeu 2D dessine ses boîtes avec `useBox`. Le module de ce paquet le donne sur three.js. Ici les textes restent en HTML, avec `@gwenjs/renderer-html` :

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

Le build relie `#gwen/visual` à ce paquet. Un kit ou un jeu qui importe `useBox` depuis `#gwen/visual` change de renderer ici, pas dans ses acteurs. Avec les deux renderers, deux lignes sont nécessaires :

- `contracts` : les deux implémentent l'entrée, donc le jeu choisit.
- `order: 1` : les deux ont une couche d'ordre 0, et deux couches du même ordre arrêtent le démarrage avec `RENDERER:LAYER_ORDER_CONFLICT`. Le HTML passe devant le canvas.

Un jeu qui n'a que ce renderer n'a besoin d'aucune des deux.

`useImage` et `preloadImage` ne sont pas encore dans ce renderer : un jeu ne se construit pas quand un de ses fichiers, ou de ses paquets, les importe.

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
