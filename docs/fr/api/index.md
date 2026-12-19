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

Lie l'acteur en cours de construction à un objet three.js. `T` est le type de cet objet (défaut `Object3D`) : `useThree<Mesh>()` type `handle.object` et la fonction `pose` comme un `Mesh`. Appelez-le de façon synchrone dans une fabrique `defineActor`. Il suit la pose de l'entité. Quand l'acteur est détruit, il détache l'objet et libère ses géométries, matériaux et textures de matériau qu'aucun autre objet attaché n'utilise ; avec `dispose: false`, il ne fait que détacher. Hors d'un acteur, il lève `CORE:OUTSIDE_ACTOR_CONTEXT` qui nomme `useThree` ; sans `ThreeRendererPlugin` installé, il lève `CORE:PLUGIN_NOT_FOUND` qui nomme `renderer:three`.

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
| `getLayerElement(name)` | Le canvas de la couche. Lève [`RENDERER_THREE:NOT_MOUNTED`](./errors.md#renderer-three-not-mounted) avant le montage, et `RENDERER:UNKNOWN_LAYER` pour un autre nom. |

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

Le sous-ensemble sérialisable des options : `layer`, `order`, `antialias` et `clearColor`. Il type la clé `rendererThree` de `gwen.config.ts`.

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

## Module

`@gwenjs/renderer-three/module` ajoute `ThreeRendererPlugin` à l'application, lit la clé `rendererThree` de `gwen.config.ts` et importe `useThree` automatiquement.
