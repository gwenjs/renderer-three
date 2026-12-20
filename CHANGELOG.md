# Changelog

## 0.1.0 (2026-12-20)


### ⚠ BREAKING CHANGES

* **module:** a top-level rendererThree section in gwen.config.ts no longer type-checks; pass the options to rendererThree(...) in modules.
* **bindings:** the attached object now sits in a holder Group that is a child of the scene, so object.parent is that holder and no longer the scene. A pose callback now receives (anchor, object) instead of (object): it places the anchor and the object keeps its local offset.

### Features

* add useThreeObject, a three.js object owned by the calling scope ([70602f0](https://github.com/gwenjs/renderer-three/commit/70602f00b8bc21ca6d9ab1149ecc83eb7fe70478))
* auto-import useThree from the module ([a359ae2](https://github.com/gwenjs/renderer-three/commit/a359ae219eb1fde4e3149055aba036e7dd9dba91))
* bind actors to three.js objects through useThree with transform2d and callback poses ([8e7c36c](https://github.com/gwenjs/renderer-three/commit/8e7c36c808cff14015ec56253b0e36894d857755))
* draw the views, free the scene resources and report a absent WebGL2 ([c7fbe64](https://github.com/gwenjs/renderer-three/commit/c7fbe649469e0bd9ccb96ba355cea380f544619c))
* **module:** module options are an imported value ([b6c7868](https://github.com/gwenjs/renderer-three/commit/b6c7868de3395ab7307d60e080dbd79f3cf62cb7))
* pose useThree objects from transform:3d by default ([42f9268](https://github.com/gwenjs/renderer-three/commit/42f92681de2de724c090403e67dee3a92c5c623d))
* register the three.js surface renderer on the render host ([021c851](https://github.com/gwenjs/renderer-three/commit/021c85124fcc1a19b7eec8fc250547fd570bfc11))


### Bug Fixes

* **bindings:** pose a holder group so the object keeps its local transform ([bfc3663](https://github.com/gwenjs/renderer-three/commit/bfc36635b31547187fd9f09e6a2510c0a24672c7))
* keep the augmentation import in the built declarations ([a1200d2](https://github.com/gwenjs/renderer-three/commit/a1200d2f2b42171f8490bc612d7bfe3ce87e5644))
* **service:** stop disposes the scene once, then drops the use counts ([e266906](https://github.com/gwenjs/renderer-three/commit/e266906dff3bf82c9d12b14443940f8167cae53c))
* **use-three:** dispose the resources of an ended actor's object, counted per user ([96c6d54](https://github.com/gwenjs/renderer-three/commit/96c6d54e8f35a6c059561a01a699c330e56d7f1c))
* **use-three:** hide the object group of an actor while its keepAlive scene sleeps ([6991f04](https://github.com/gwenjs/renderer-three/commit/6991f0404f9dd645c9c1193a2049b7a9b9076ce6))


### Miscellaneous Chores

* release 0.1.0 ([40fb3eb](https://github.com/gwenjs/renderer-three/commit/40fb3eb013c6f4787ab10e06c5bf503718f1bc6c))
