# Erreurs

Chaque erreur de `@gwenjs/renderer-three` est une `GwenRendererThreeError`. Son `code` commence par `RENDERER_THREE:` et son `docsUrl` pointe vers l'ancre de son code sur la page anglaise (les ancres de ce site sont les mêmes). L'indice (`hint`) d'une erreur n'est écrit que dans un build de développement.

## Codes

### RENDERER_THREE:WEBGL_UNAVAILABLE {#renderer-three-webgl-unavailable}

Le navigateur ne peut pas créer de contexte WebGL2. L'erreur three.js est la `cause`. L'erreur est signalée sur `engine.errors`, pas levée : le renderer est désenregistré, aucun canvas ne reste et le moteur continue.

Exécutez dans un navigateur avec WebGL2, ou passez `createRenderer` dans les options du plugin pour un test sans interface.

### RENDERER_THREE:NOT_MOUNTED {#renderer-three-not-mounted}

`ThreeRendererService.getLayerElement` a été appelée avant le montage du renderer : le canvas n'existe pas encore.

Lisez le canvas après le démarrage du moteur. L'hôte de rendu monte le renderer à `engine:init`.

### RENDERER_THREE:OBJECT_ALREADY_ATTACHED {#renderer-three-object-already-attached}

`ThreeActorHandle.attach` a reçu un `Object3D` qu'un autre acteur détient déjà. Le message nomme l'entité.

Attachez un objet par acteur, ou détachez-le d'abord de l'autre acteur.

## Autres erreurs possibles

| Code | Quand |
|---|---|
| `CORE:OUTSIDE_ACTOR_CONTEXT` | `useThree` a été appelé hors d'une fabrique d'acteur. |
| `CORE:PLUGIN_NOT_FOUND` | `useThree` a été appelé alors qu'aucun plugin ne fournit `renderer:three`. |
| `RENDERER:COLOR_INVALID` | En développement, `useBox`, `useImage` ou leur `set` a reçu une couleur qui n'est pas `#rgb` ou `#rrggbb`. |
| `RENDERER:IMAGE_LOAD_FAILED` | Sur `engine.errors`, ou depuis `preloadImage` : le fichier d'une image ne charge pas. |
| `RENDERER:SURFACE_INVALID` | `layers` contient plus d'une couche monde. |
| `RENDERER:TILES_INVALID` | `useTiles` a reçu une carte fausse, en développement. Sur `engine.errors` : son image montre la faute, ou la carte est trop grande pour la carte graphique, en production aussi. |
| `RENDERER:UNKNOWN_LAYER` | `getLayerElement` a reçu un nom qui n'est pas une couche. |

Les espaces de noms `CORE:` et `RENDERER:` sont documentés sur la page des erreurs des docs GWEN.
