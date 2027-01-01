# Jeu 2D sur three.js

Un jeu 2D dessine ses boîtes avec `useBox` et ses images avec `useImage`. Le module de ce paquet les donne sur three.js. Ici les textes restent en HTML, avec `@gwenjs/renderer-html` :

```ts
import { defineConfig } from "@gwenjs/app";
import rendererHtml from "@gwenjs/renderer-html/module";
import rendererThree from "@gwenjs/renderer-three/module";

export default defineConfig({
  modules: [rendererThree({ clearColor: 0x87ceeb }), rendererHtml()],
  contracts: { visual: "@gwenjs/renderer-three" },
});
```

Le build relie `#gwen/visual` à ce paquet. Un kit ou un jeu qui importe `useBox` ou `useImage` depuis `#gwen/visual` change de renderer ici, pas dans ses acteurs. Les deux renderers implémentent l'entrée, donc cet import a besoin du choix dans `contracts` : sans lui, il échoue avec `APP:CONFIG_INVALID`. Un jeu où rien n'importe l'entrée, ou qui n'a que ce renderer, n'a pas besoin de cette ligne.

Les deux modules démarrent ensemble sans aucune option, le HTML par-dessus la scène. Si vous déclarez vos propres couches HTML, ne donnez à aucune l'ordre de la scène, 0 par défaut : le démarrage s'arrête avec `RENDERER:LAYER_ORDER_CONFLICT`.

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

y descend, une unité vaut un pixel CSS au zoom 1, et l'ancre est le point de la boîte posé sur l'acteur. Voir [l'entrée visual](./../api/index.md#l-entree-visual). `#gwen/backdrop` est relié de la même façon, pour les tuiles et les décors d'un niveau : voir [l'entrée des décors](./../api/index.md#l-entree-des-decors).

## Dessiner une image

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

Rien n'est dessiné avant l'arrivée du fichier. Avec `preloadImage` dans `onPreload`, l'image est là dès la première frame de la scène. Les règles des tailles, de `repeat` et des erreurs sont dans [les images](./../api/index.md#les-images).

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

Toutes les boîtes d'un même ordre sont un seul appel de dessin, quel que soit leur nombre, et les images d'un même fichier aussi. Une image entre deux boîtes en fait trois. Un ordre par boîte coûterait un appel de dessin par boîte : gardez peu d'ordres, et laissez l'ordre de création faire le reste.
