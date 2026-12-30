# Canvas et cycle de vie

## Le canvas

Le plugin crée son propre canvas et le retire. Au démarrage du moteur, l'hôte de rendu monte le renderer et la racine de l'hôte contient exactement un `<canvas data-gwen-layer="renderer:three:world">` (le nom de la couche est l'option `layer`). Le canvas remplit la racine ; l'hôte l'ordonne parmi les autres renderers avec l'option `order`. Un plugin installé après le démarrage est monté tout de suite.

### La taille dans la page

Chaque côté du canvas fait `100%` de la racine. Là où cela donne 0, le canvas prend la taille que gwen donne : c'est la hauteur d'un `body` qui n'en écrit pas. Une page sans CSS montre donc le jeu. Le renderer écrit de nouveau ces deux côtés chaque fois que gwen donne une taille : donnez votre taille à la racine, pas au canvas. Là où un côté fait `100%` de 0, cette taille l'emporte aussi sur un `min-height` ou un `min-width` plus petit que votre page met sur `canvas`.

Trois pages ont besoin d'une ligne de CSS :

- **Aucun CSS.** Le navigateur donne une marge à `body`, donc la page peut avoir une barre de défilement. Quand cette barre prend une partie de la largeur, l'image est un peu écrasée et floue. Ajoutez `body { margin: 0 }`.
- **Un texte ou un padding dans un `body` sans hauteur.** Le canvas a la hauteur du texte et du padding, donc l'image est écrasée. Donnez une hauteur à `body` avec `html, body { height: 100%; margin: 0 }`, ou mettez le jeu dans un élément à lui, avec une taille.
- **Un élément qui se replie à une hauteur de 0.** Un jeu à taille fixe, donnée par un `screenSizeProvider`, en sort. Ajoutez `overflow: hidden` à l'élément.

C'est mesuré dans Chromium. Dans Firefox et dans WebKit, seule la règle CSS du canvas a été mesurée, sur une page sans jeu : elle donne les mêmes tailles.

### Les pixels du canvas

Le canvas a un pixel pour chaque pixel de l'écran que sa boîte couvre. L'image est donc nette à toute place dans la page, aussi à une densité qui n'est pas entière, comme 1,25 ou 1,5. Le navigateur compte ces pixels après une image, et l'image suivante prend ce compte. Une image peut donc être légèrement floue après un changement de place ou de taille du jeu, et un jeu qui bouge dans sa page à chaque image peut le rester tant qu'il bouge. Un `transform` de votre page qui déplace le jeu d'une partie de pixel le rend flou aussi : pour mettre le jeu au milieu, prenez `margin` ou une grille, pas `translate(-50%, -50%)`.

Le canvas a la taille que gwen donne multipliée par la densité, arrondie, tant que le navigateur n'a pas compté, et là où la boîte n'est pas celle du jeu : un jeu à taille fixe garde son nombre de pixels, et la page étire l'image. Une boîte à moins de `densité / 2 + 1,5` pixels de cette taille est celle du jeu. Un jeu à taille fixe peut donc avoir un ou deux pixels de plus, quand son élément a presque cette taille : à la densité 3, un jeu de 200 dans un élément de 200,5 a 602 pixels et non 600.

C'est mesuré dans Chromium. Firefox donne aussi ce compte, mais aucun jeu n'y a été mesuré. Safari ne le donne pas, donc l'image peut y être légèrement floue.

Le renderer vit dans le plugin d'un seul moteur : deux moteurs dans une page ont deux canvas, et arrêter l'un laisse l'autre dessiner.

## Vues

À chaque `engine:render`, le renderer dessine une fois par vue de caméra active. Chaque vue a son propre viewport et son propre scissor. Le ratio de pixels du renderer reste à 1 : voir [les pixels du canvas](#les-pixels-du-canvas).

Sans caméra active, le canvas est effacé et rien n'est dessiné. Dans un build de développement, si la scène contient quelque chose à dessiner, un avertissement est journalisé par montage : `The three.js renderer has objects to draw but no active camera view.` Un build de production ne journalise rien.

Dès qu'un jeu a appelé `useBox` ou `useImage` de [l'entrée visual](./../api/index.md#l-entree-visual), chaque viewport sans caméra active est dessiné depuis (0, 0) au zoom 1, sans l'avertissement. Il prend les mêmes pixels du canvas qu'avec une caméra.

## Pas de WebGL2

Si le navigateur ne peut pas créer de contexte WebGL2, l'hôte désenregistre le renderer et signale [`RENDERER_THREE:WEBGL_UNAVAILABLE`](./../api/errors.md#renderer-three-webgl-unavailable) sur `engine.errors`, avec l'erreur three.js en `cause`. Aucun canvas ne reste. Le moteur et les autres renderers continuent, et le démarrage n'échoue pas.

```ts
import type { GwenEngine } from "@gwenjs/core";

export function watchWebgl(engine: GwenEngine, showFallback: () => void): void {
  engine.errors.on((event) => {
    if (event.code === "RENDERER_THREE:WEBGL_UNAVAILABLE") showFallback();
  });
}
```

Pour un test sans interface, passez `createRenderer` dans les options du plugin. Elle renvoie un objet qui porte les méthodes de `RendererLike` : un test n'a donc pas besoin de GPU. Une fonction ne peut pas venir de `gwen.config.ts` : installez vous-même `ThreeRendererPlugin({ createRenderer })`.

## Arrêt et rechargement à chaud

`engine.stop()` retire le canvas et appelle `dispose` et `forceContextLoss` sur le renderer. Il libère aussi chaque géométrie, matériau et texture sous la scène, une seule fois chacun. Si la fin d'un acteur vient d'en libérer un, l'arrêt ne le libère pas de nouveau, sauf si une image a été dessinée depuis : un objet que vous avez ajouté à `scene` peut encore l'utiliser, et three.js le remet alors sur la carte graphique. Une texture est libérée quand elle est posée sur une propriété de matériau comme `map` ; une texture utilisée comme `scene.background`, comme `scene.environment` ou comme uniform ne l'est pas. Pour garder un objet, appelez `detach()` avant l'arrêt, ou attachez-le avec `useThree({ dispose: false })` : l'arrêt termine d'abord l'acteur, ce qui ne fait que détacher l'objet. C'est alors à vous de libérer ses ressources.

Retirer le plugin (`unuse`) démonte les mêmes éléments, mais ne termine aucun acteur : les ressources d'un objet encore attaché sont libérées, même avec `dispose: false`. Réinstaller le plugin monte un nouveau canvas.

## L'entrée three

`@gwenjs/renderer-three/three` est `export * from "three"` à la version épinglée du plugin. Importez three.js depuis là, pour que le jeu et le plugin utilisent une seule copie. Les addons (`three/addons/...`) ne sont pas réexportés.

three.js est volumineux. La taille du bundle du plugin est mesurée avec `node scripts/measure-bundle.mjs` et consignée dans `bundle-budget.json` ; le test `pnpm test:bundle` échoue quand le bundle dépasse le budget enregistré.
