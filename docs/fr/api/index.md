# API

```ts
import { ThreeRendererPlugin, useThree } from "@gwenjs/renderer-three";
```

L'entrée `./module` contient le module de build, et `./three` réexporte `three`.

## ThreeRendererPlugin

`ThreeRendererPlugin(options?: ThreeRendererOptions): GwenPlugin`

Enregistre une couche canvas sur l'hôte de rendu et fournit le service `renderer:three`. Il exige les services `layerManager`, `transform:2d` et `transform:3d`. Sans l'hôte de rendu, `engine.use` rejette avec une erreur de dépendance de plugin qui nomme `layerManager`.

Un renderer de surface possède une seule couche monde : `layers` avec deux couches monde rejette l'installation avec `RENDERER:SURFACE_INVALID`.

## useThree

`useThree<T extends Object3D = Object3D>(options?: ThreeActorOptions<T>): ThreeActorHandle<T>`

Lie l'acteur en cours de construction à un objet three.js. `T` est le type de cet objet (défaut `Object3D`) : `useThree<Mesh>()` type `handle.object` et la fonction `pose` comme un `Mesh`. Appelez-le de façon synchrone dans une fabrique `defineActor`. Il suit la pose de l'entité. Quand l'acteur est détruit, il détache l'objet et libère ses géométries, matériaux et textures de matériau qu'aucun autre objet attaché n'utilise ; avec `dispose: false`, il ne fait que détacher. Pendant que sa scène `keepAlive` dort, le groupe de l'objet est masqué. Hors d'un acteur, il lève `CORE:OUTSIDE_ACTOR_CONTEXT` qui nomme `useThree` ; sans `ThreeRendererPlugin` installé, il lève `CORE:PLUGIN_NOT_FOUND` qui nomme `renderer:three`.

## useThreeObject

`useThreeObject<T extends Object3D>(object: T, options?: ThreeObjectOptions): ThreeObjectHandle<T>`

Place dans la scène un objet qui n'est pas un acteur (une lumière, un mesh statique) pour la durée de la portée appelante : une fabrique de scène, `onEnter`, un acteur ou un système. Quand cette portée se termine, l'objet quitte la scène et ses géométries, matériaux et textures de matériau que personne d'autre n'utilise sont libérés. Pendant qu'une scène `keepAlive` dort, ses objets sont hors de la scène et ne sont pas libérés ; ils reviennent quand on entre de nouveau dans la scène. Hors d'une portée, il lève `CORE:OUTSIDE_CLEANUP_CONTEXT` qui nomme `useThreeObject`, avant que l'objet soit ajouté. Optionnel : un jeu qui ne l'importe pas n'en contient rien.

## ThreeObjectOptions

| Membre | Type | Rôle |
|---|---|---|
| `dispose` | `boolean` | Défaut `true` : à la fin de la portée, libère les ressources que personne d'autre n'utilise. `false` : l'objet quitte seulement la scène. |

## ThreeObjectHandle

| Membre | Comportement |
|---|---|
| `object` | L'objet passé à `useThreeObject` (type `T`). |
| `remove()` | Retire l'objet de la scène. Rien n'est libéré, ni alors ni à la fin de la portée. |
| `dispose()` | Retire l'objet de la scène et libère les ressources que personne d'autre n'utilise. Un deuxième appel, ou `remove()` ensuite, ne fait rien. |

## ThreeActorOptions

| Membre | Type | Rôle |
|---|---|---|
| `pose` | `"transform3d" \| "transform2d" \| ((anchor: Object3D, object: T) => void)` | D'où vient la pose de l'objet. Défaut `"transform3d"`. Une fonction reçoit le groupe à poser et l'objet, et place le groupe. Voir les [poses](../guide/poses.md). |
| `dispose` | `boolean` | Défaut `true` : quand l'acteur est détruit, les ressources de l'objet sont libérées dès qu'aucun autre objet attaché ne les utilise. `false` : l'objet est seulement détaché. |

## ThreeActorHandle

| Membre | Comportement |
|---|---|
| `attach(object: T)` | Place l'objet dans un groupe de la scène et commence à poser le groupe. La transformation locale de l'objet reste un décalage par rapport à la pose. Remplace l'objet précédent du handle. Lève [`RENDERER_THREE:OBJECT_ALREADY_ATTACHED`](./errors.md#renderer-three-object-already-attached) quand un autre handle détient l'objet. |
| `detach()` | Retire l'objet et son groupe de la scène sans libérer l'objet, et arrête de le poser. La transformation locale de l'objet reste telle quelle. |
| `dispose()` | Détache l'objet, puis libère ses géométries, matériaux et textures de matériau qu'aucun autre objet attaché n'utilise. Un deuxième appel ne fait rien. |
| `object` | L'objet attaché lui-même (type `T`), pas son groupe, ou `null`. |

## ThreeRendererService

Le service fourni sous `renderer:three`. Lisez-le avec `useService("renderer:three")` ou `engine.inject("renderer:three")`.

| Membre | Comportement |
|---|---|
| `name` | `"renderer:three"`. |
| `scene` | La `Scene` three.js, dès l'installation du plugin. |
| `bind(entity, pose?)` | Lie une entité à un objet et renvoie un `ThreeActorHandle`. `useThree()` l'appelle pour l'acteur courant ; appelez-le vous-même depuis un système qui a un identifiant d'entité et pas d'acteur. |
| `resources` | Les compteurs d'usage des géométries, matériaux et textures de matériau des objets attachés : `retain(root)` et `release(root, dispose)`. Une ressource est libérée quand son dernier utilisateur la relâche avec `dispose` à vrai ; une ressource jamais retenue n'est pas touchée. |
| `getLayerElement(name)` | Le canvas de la couche. Lève [`RENDERER_THREE:NOT_MOUNTED`](./errors.md#renderer-three-not-mounted) quand le renderer n'est pas monté, et `RENDERER:UNKNOWN_LAYER` pour un autre nom. |

Le service implémente aussi le contrat de surface de l'hôte de rendu (`mount`, `unmount`, `resize`, `renderViews`).

```ts
import type { GwenEngine } from "@gwenjs/core";

export function sceneOf(engine: GwenEngine) {
  return engine.inject("renderer:three").scene;
}
```

## ThreeRendererOptions

| Option | Type | Défaut |
|---|---|---|
| `layer` | `string` | `"world"` |
| `order` | `number` | `0` |
| `layers` | `Record<string, LayerDef>` | une couche monde nommée `layer` |
| `antialias` | `boolean` | `false` |
| `clearColor` | `number` | `0x000000` |
| `createRenderer` | `(canvas: HTMLCanvasElement) => RendererLike` | un `WebGLRenderer` sur le canvas |

`createRenderer` est une fonction : elle ne peut pas venir de `gwen.config.ts`.

## ThreeRendererModuleOptions

Le sous-ensemble sérialisable des options : `layer`, `order`, `antialias` et `clearColor`. Il type l'argument de `rendererThree({ ... })` dans `modules` de `gwen.config.ts`.

## ThreeRendererProvides

La déclaration fusionnée dans `GwenProvides` : `{ "renderer:three": ThreeRendererService }`.

## RendererLike

Le sous-ensemble de `WebGLRenderer` que le plugin appelle : `setPixelRatio`, `setSize`, `setViewport`, `setScissor`, `setScissorTest`, `setClearColor`, `clear`, `render`, `dispose` et `forceContextLoss`. Un test l'implémente avec un faux.

## RendererThreeErrorCodes

Les trois codes : `RENDERER_THREE:WEBGL_UNAVAILABLE`, `RENDERER_THREE:NOT_MOUNTED` et `RENDERER_THREE:OBJECT_ALREADY_ATTACHED`. Voir les [erreurs](./errors.md).

## RendererThreeErrorCode

L'union des trois valeurs de `RendererThreeErrorCodes`.

## GwenRendererThreeError

La classe de toutes les erreurs du plugin. Son `docsUrl` pointe vers l'ancre de son code sur [la page des erreurs](./errors.md).

## L'entrée visual {#l-entree-visual}

`@gwenjs/renderer-three/visual` dessine les boîtes et les images d'un jeu 2D : `useBox(look)` et `useImage(look)`, appelés dans la factory d'un acteur. En dehors, ils lèvent `CORE:OUTSIDE_ACTOR_CONTEXT` avec leur nom. En développement, une couleur qui n'est pas `#rgb` ou `#rrggbb` lève `RENDERER:COLOR_INVALID`, et un nombre faux lève `RENDERER:LOOK_INVALID`, à l'appel et dans `set` : `NaN` ou une valeur infinie dans n'importe quel champ, un côté de `frame` ou de `repeat` qui n'est pas au-dessus de 0, et un `w` ou un `h` négatif pour une image, que `flipX` et `flipY` retournent. Après un `set` qui lève, le look est dessiné comme avant. Un `w` ou un `h` de 0 ne dessine rien, sans message, et un côté négatif d'une boîte est dessiné de l'autre côté de son ancre. L'entrée exporte aussi [`preloadImage`](#les-images) et les types `AssetRef`, `BoxLook`, `HexColor`, `ImageLook`, `VisualHandle` et `VisualStyle`.

```ts
import { defineActor, useTransform } from "@gwenjs/core/actor";
import { useBox } from "@gwenjs/renderer-three/visual";

export const Crate = defineActor("Crate", () => {
  useTransform();
  const body = useBox({ w: 40, h: 20, color: "#c5a", anchor: [0.5, 1] });
  return { hit: () => body.set({ color: "#f00" }) };
});
```

Une boîte ou une image suit l'acteur : place, rotation et échelle. Sans transform, elle est en (0, 0). `order` est un nombre quelconque, 0 par défaut : le plus haut est devant, et à ordre égal le dernier look créé est devant. Un look n'est pas dessiné tant que la scène de son acteur dort, tant que son acteur attend dans son pool, ni tant que le jeu met son acteur en pause. Une scène modale seule ne le cache pas.

- `round: true` dessine l'ellipse de la boîte.
- Un viewport sans caméra active est dessiné comme depuis une caméra en (0, 0) et au zoom 1.
- Tous les looks d'un même ordre sont un seul mesh. Il coûte un appel de dessin, et un de plus à chaque passage entre boîtes et images, ou d'un fichier à un autre. Utilisez peu d'ordres différents, et mettez dans un même fichier les images dessinées ensemble.
- Pour dessiner votre objet entre deux ordres, donnez-lui un `renderOrder`, et `transparent: true` à son matériau. Un objet opaque est toujours derrière les looks.
- Dans une vue 2D, y descend, donc three.js voit le dos de vos faces : utilisez `side: DoubleSide`.

### Les images {#les-images}

`useImage({ image, frame, repeat, flipX, flipY, tint, pixelated })` dessine un fichier, ou sa partie `frame`.

- Sans `w` ni `h`, une unité vaut un pixel de la partie. Avec un seul des deux, l'autre garde le rapport. `set({ frame })` recalcule un côté que vous n'avez jamais donné.
- `repeat: [w, h]` remplit la boîte de copies de la partie, chacune de cette taille. La première est en haut à gauche de la boîte, et les dernières sont coupées à ses bords. Un côté de la boîte que vous ne donnez pas est celui d'une copie.
- Avec un côté de zéro ou moins, pour la boîte, la partie ou une copie, rien n'est dessiné. En développement, seul un `w` ou un `h` de 0 est accepté : les autres lèvent une erreur.
- `flipX` et `flipY` retournent toute la boîte, copies comprises, et ne la déplacent pas.
- `tint` multiplie les valeurs du fichier, comme le fait CSS. `undefined` l'enlève.
- Une partie ne prend jamais la couleur de sa voisine dans le fichier. Le filtre est linéaire ; `pixelated: true` garde des pixels nets, pour la vie du look. Quand ni l'image ni sa caméra plate ne tournent, chaque colonne et chaque ligne de l'écran montre une colonne et une ligne du fichier. Avec une perspective, ou quand votre jeu dessine lui-même la scène au milieu d'une vue, quelques pixels d'une grande image peuvent montrer le voisin.
- Rien n'est dessiné avant l'arrivée du fichier, ni après `set({ image })` vers un fichier qui n'est pas encore là. Quand il arrive, l'image a le look de ce moment.
- Un fichier qui ne charge pas ne dessine rien et arrive sur `engine.errors` avec `RENDERER:IMAGE_LOAD_FAILED`, une fois par chargement, quel que soit le nombre d'acteurs. Le look reste vide tant que vous ne lui donnez pas un autre fichier. Un acteur créé plus tard charge à nouveau le fichier : si l'échec se répète, l'erreur aussi.
- Un fichier d'une autre origine a besoin de `Access-Control-Allow-Origin` de son serveur.

`preloadImage(image)` charge le fichier avant qu'un look le demande, et rejette avec le même code. Appelez-la là où le moteur est actif : dans le `onPreload` d'une scène, qui l'attend, ou dans un système ou un plugin. Chaque fichier est une texture, libérée à l'arrêt du moteur. Les looks, les cartes et les décors la partagent. Un SVG est aussi net que son fichier quand il est dessiné plus grand, ou sur un écran dense. Sa texture double tant que l'écran le demande et que son plus grand côté reste à 1024 pixels ou moins. Cette mémoire est rendue 120 images du jeu après le départ du dernier qui dessine le fichier, dès qu'un autre SVG a besoin de la place, ou à l'arrêt du moteur. Tous les SVG d'un jeu prennent au plus 64 Mio de plus sur la carte graphique. Au-delà de ces limites un SVG est flou : pour un très grand, écrivez la taille voulue dans le fichier, et donnez `w` et `h` au look. Avec `pixelated`, il garde les pixels de son fichier. Une adresse qui ne dit pas son type, comme `/badge.php`, marche aussi quand le serveur dit `image/svg+xml`, mais pas dans Safari : là, un tel SVG est flou. Dans tous les navigateurs, un SVG est flou quand son adresse finit comme celle d'un bitmap, par exemple `.png`.

## L'entrée des décors {#l-entree-des-decors}

`@gwenjs/renderer-three/backdrop` dessine le niveau : `useTiles({ grid, image })` dessine une carte de tuiles, et `useScenery({ image })` une image, comme un ciel ou une colline. Appelez-les dans une scène, un système ou un acteur : ailleurs dans votre jeu, elles lèvent une erreur avec leur nom. Une carte ou une image tient au monde : elle ne suit pas l'acteur qui l'a faite. Elle part avec son propriétaire, et elle est cachée pendant qu'il dort ou attend dans un pool.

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

- `at` est le coin en haut à gauche, en unités du monde. `grid` est lue à l'appel. L'objet donné à `buildTilemapPhysicsChunks` de `@gwenjs/physics2d` est une `grid` : donnez la même place à `at` et à l'`origin` des collisions.
- Une image de décor a la taille de son fichier, une unité pour un pixel. `repeat` la dessine encore et encore, sans fin : sur `"x"`, sur `"y"` ou sur `"both"`.
- Un SVG est aussi net que son fichier ici aussi, dans les limites de [l'entrée visual](#l-entree-visual). Un SVG dont un côté dépasse 512 pixels ne grandit pas, et un décor n'a ni `w` ni `h` : sur un écran dense, dessinez un grand ciel avec `useImage`, depuis un fichier de plus de pixels.
- `parallax: [0.5, 0.5]` bouge deux fois moins vite que la caméra, et `[0, 0]` reste fixe à l'écran. Pour aligner une couche sur le niveau quand la caméra est en `c` : `at = -c * (1 - parallax)`.
- `front: true` la dessine devant tous les dessins de [l'entrée visual](#l-entree-visual), et non derrière. `order` compte parmi les cartes et les images de décor du même côté.
- `set` change `at`, `parallax`, `order`, `opacity` et `visible`. Rien n'est dessiné avant l'arrivée de l'image ; ce que `set` a donné avant est gardé.
- Une carte est un seul appel de dessin, quelle que soit sa taille, et une image avec `repeat` aussi. Un objet opaque de votre jeu est dessiné avant elles toutes : sans `transparent: true` sur son matériau, il est derrière elles.
- En développement, une carte fausse lève [`RENDERER:TILES_INVALID`](./errors.md), ou l'envoie une fois sur `engine.errors` quand c'est son image qui montre la faute. En production, les tuiles fausses sont vides. Une carte contient au plus autant de tuiles que le carré du plus grand côté d'une texture : 4 millions sur toute carte graphique. Au-dessus, rien n'est dessiné et `RENDERER:TILES_INVALID` arrive sur `engine.errors`, en production aussi.
- `pixelated: true` garde des pixels nets. Avec une caméra plate qui ne tourne pas, chaque colonne et chaque ligne de l'écran montre une colonne et une ligne de l'image. C'est mesuré aux zooms 1,5, 2,3 et 2,5, avec une caméra à un multiple de 1/8 ou de 1/10 d'unité, et avec une caméra sur des unités entières jusqu'à 263 000 unités de `(0, 0)` pour une carte et 1 000 000 pour une image avec `repeat`. Ailleurs, une colonne peut être coupée en deux, mais c'est rare : 1 vue sur 360.

## Module

`@gwenjs/renderer-three/module` exporte le module en `default`. `rendererThree({ ... })` dans `modules` de `gwen.config.ts` ajoute `ThreeRendererPlugin` à l'application avec ces options, et importe `useThree` et `useThreeObject` automatiquement. Il implémente aussi `#gwen/visual` avec [l'entrée visual](#l-entree-visual) et `#gwen/backdrop` avec [l'entrée des décors](#l-entree-des-decors) : voir [Jeu 2D sur three.js](./../guide/2d-game.md).
