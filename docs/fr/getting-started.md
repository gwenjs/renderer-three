# Démarrage

```sh
gwen add renderer-three
```

Ajoutez le module à `gwen.config.ts` : importez-le de `@gwenjs/renderer-three/module` et appelez-le dans `modules`. Les options sont l'argument de l'appel, et sont facultatives.

```ts
import { defineConfig } from "@gwenjs/app";
import rendererThree from "@gwenjs/renderer-three/module";

export default defineConfig({
  modules: [rendererThree({ antialias: true, clearColor: 0x101820 })],
});
```

| Option | Défaut | Rôle |
|---|---|---|
| `layer` | `"world"` | Nom de la couche. Le canvas porte l'étiquette `renderer:three:<layer>`. |
| `order` | `0` | Ordre en Z de la couche parmi les autres renderers de la page. |
| `antialias` | `false` | Transmis au `WebGLRenderer`. |
| `clearColor` | `0x000000` | Couleur du canvas quand il est effacé. |

## Ce dont le plugin a besoin

Le plugin exige trois services du moteur : `layerManager` (l'hôte de rendu, installé par l'application GWEN), `transform:2d` et `transform:3d` (fournis par le cœur). Il dessine ce que voient les caméras actives : le jeu a donc besoin d'une caméra qui écrit un état pour un viewport. Sans caméra active, le canvas est effacé et rien n'est dessiné, sauf si le jeu dessine avec `useBox` ou `useImage` : voir [canvas et cycle de vie](./guide/lifecycle.md).

## Attacher un mesh à un acteur

`useThree()` lie l'acteur en cours de construction à un objet three.js. L'objet suit la transformation de l'acteur, et garde sa propre `position`, `rotation` et `scale` locales comme décalage par rapport à elle.

```ts
import { defineActor, definePrefab, useTransform3D } from "@gwenjs/core/actor";
import { useThree } from "@gwenjs/renderer-three";
import { BoxGeometry, Mesh, MeshNormalMaterial } from "@gwenjs/renderer-three/three";

export const Crate = defineActor("Crate", definePrefab([]), () => {
  const transform = useTransform3D();
  const three = useThree();
  three.attach(new Mesh(new BoxGeometry(1, 1, 1), new MeshNormalMaterial()));
  return { transform };
});
```

Dans un projet GWEN, le module importe `useThree` automatiquement : l'import y est facultatif. `@gwenjs/renderer-three/three` réexporte `three` à la version avec laquelle le plugin a été mesuré : utilisez-le pour que le jeu et le plugin partagent une seule copie.

La pose par défaut est `transform3d` : l'acteur doit appeler `useTransform3D()`. Un acteur qui a un nœud 2D utilise `useThree({ pose: "transform2d" })`. Voir les [poses](./guide/poses.md).

## Lumières

Une lumière est un `Object3D` : attachez-la à un acteur comme un mesh. Un acteur sans nœud de transformation laisse l'objet là où vous l'avez mis : réglez donc sa `position` vous-même.

```ts
import { defineActor, definePrefab } from "@gwenjs/core/actor";
import { useThree } from "@gwenjs/renderer-three";
import { DirectionalLight } from "@gwenjs/renderer-three/three";

export const Lights = defineActor("Lights", definePrefab([]), () => {
  const sun = new DirectionalLight(0xffffff, 2);
  sun.position.set(5, 10, 7);
  useThree().attach(sun);
  return {};
});
```

Tout ce qui est sous la scène du renderer est libéré quand le moteur s'arrête. Voir [canvas et cycle de vie](./guide/lifecycle.md).
