import { GwenError, RENDERER_CONTRACT_VERSION } from "@gwenjs/schema";
import type { IGwenLogger, LayerDef, RenderView } from "@gwenjs/schema";
import { Camera, Scene, WebGLRenderer } from "three";
import { createBindings } from "./bindings.js";
import type { PoseReaders } from "./bindings.js";
import { createResourceCounts, disposeSceneResources } from "./dispose.js";
import type { Disposable } from "./dispose.js";
import { GwenRendererThreeError, RendererThreeErrorCodes } from "./errors.js";
import { countPixels, endOf, isBoxOf } from "./pixels.js";
import type { PixelCounter, PixelSize } from "./pixels.js";
import type { RendererLike, ThreeRendererOptions, ThreeRendererService } from "./types.js";

/** Any number above the pixels of a screen: it takes 1px past every size. */
const FAR = 1_000_000;

/**
 * A side of the canvas in the page: `100%` of the root of the game, or `size`, the one that gwen gives,
 * where `100%` is 0, as in a `body` that writes no height.
 *
 * `1px - 100%` tells the two apart. With a root of 1px or more it is 0 or less, so `max` keeps `100%`.
 * With a root of 0 it is 1px, and `FAR` times 1px is more than `size`, so `min` keeps `size`.
 *
 * It is CSS, not a measure in `resize`: a root can take a size after the last `resize` of gwen.
 */
const sideOf = (size: number): string => `max(100%, min(${size}px, (1px - 100%) * ${FAR}))`;

function createCamera(): Camera {
  const camera = new Camera();
  camera.matrixAutoUpdate = false;
  camera.matrixWorldAutoUpdate = false;
  return camera;
}

/** Build the surface service of one engine. All state lives in this closure. */
export function createThreeService(
  log: IGwenLogger,
  options: ThreeRendererOptions,
  readers: PoseReaders,
): ThreeRendererService {
  const layerName = options.layer ?? "world";
  const layers: Record<string, LayerDef> = options.layers ?? {
    [layerName]: { order: options.order ?? 0, coordinate: "world" },
  };
  const scene = new Scene();
  let draws = 0;
  /**
   * The value of `draws` when a resource was disposed. An object added to `scene` by hand has no use
   * count, so it can still hold that resource: the next draw puts it back on the graphics card.
   */
  const disposedAt = new WeakMap<Disposable, number>();
  const resources = createResourceCounts((item) => void disposedAt.set(item, draws));
  const bindings = createBindings(scene, readers, resources);
  const cameras: Camera[] = [];
  let canvas: HTMLCanvasElement | undefined;
  let gpu: RendererLike | undefined;
  let size: readonly [number, number, number] | undefined;
  /** `size` in pixels of the screen. The canvas can have a little more or less: see `takeCount`. */
  let rounded: PixelSize = [0, 0];
  let counter: PixelCounter | undefined;
  let warned = false;

  /** Give the canvas its pixels. A write takes the picture away, so the same number is not written again. */
  const write = ([width, height]: PixelSize): void => {
    if (canvas === undefined || (canvas.width === width && canvas.height === height)) return;
    canvas.width = width;
    canvas.height = height;
    gpu?.setSize(width, height, false);
  };

  /** Give the canvas the count of the browser, or the size of gwen when the box is not the one of the game. */
  const takeCount = (): void => {
    const counted = counter?.take();
    // It is 0 when the page hides the canvas.
    if (size === undefined || counted === undefined || counted[0] === 0 || counted[1] === 0) return;
    write(isBoxOf(counted, rounded, size[2]) ? counted : rounded);
  };

  const applySize = (): void => {
    if (canvas === undefined || gpu === undefined || size === undefined) return;
    const [width, height, dpr] = size;
    counter?.forget();
    rounded = [Math.round(width * dpr), Math.round(height * dpr)];
    write(rounded);
    canvas.style.width = sideOf(width);
    canvas.style.height = sideOf(height);
  };

  return {
    name: "renderer:three",
    contractVersion: RENDERER_CONTRACT_VERSION,
    kind: "surface",
    layers,
    scene,
    bind: bindings.bind,
    resources,
    mount(container) {
      if (canvas !== undefined) return;
      const element = container.ownerDocument.createElement("canvas");
      element.style.width = "100%";
      element.style.height = "100%";
      container.appendChild(element);
      try {
        gpu = (
          options.createRenderer ??
          ((target) => new WebGLRenderer({ canvas: target, antialias: options.antialias ?? false }))
        )(element);
      } catch (cause) {
        element.remove();
        throw new GwenRendererThreeError(
          RendererThreeErrorCodes.WEBGL_UNAVAILABLE,
          "WebGL2 is not available, so the three.js renderer cannot create its context.",
          { composable: "ThreeRendererPlugin", cause },
        );
      }
      canvas = element;
      counter = countPixels(element);
      gpu.setPixelRatio(1);
      gpu.setScissorTest(true);
      gpu.setClearColor(options.clearColor ?? 0x000000);
      applySize();
    },
    unmount() {
      if (canvas === undefined) return;
      bindings.showAll();
      disposeSceneResources(scene, (item) => disposedAt.get(item) === draws);
      bindings.clear();
      counter?.end();
      counter = undefined;
      gpu?.dispose();
      gpu?.forceContextLoss();
      canvas.remove();
      canvas = undefined;
      gpu = undefined;
      cameras.length = 0;
      warned = false;
    },
    resize(width, height, dpr) {
      size = [width, height, dpr];
      applySize();
    },
    getLayerElement(name) {
      if (!Object.hasOwn(layers, name)) {
        throw new GwenError("RENDERER:UNKNOWN_LAYER", `Unknown layer "${name}".`, {
          composable: "ThreeRendererService.getLayerElement",
        });
      }
      if (canvas === undefined) {
        throw new GwenRendererThreeError(
          RendererThreeErrorCodes.NOT_MOUNTED,
          "The three.js canvas does not exist before the renderer is mounted.",
          { composable: "ThreeRendererService.getLayerElement" },
        );
      }
      return canvas;
    },
    renderViews(views: readonly RenderView[]) {
      if (canvas === undefined || gpu === undefined) return;
      takeCount();
      // Before the write, which takes an object that waits for its pose out of the scene.
      const drawable = scene.children.length > 0;
      bindings.write();
      if (views.length === 0) {
        gpu.setScissor(0, 0, canvas.width, canvas.height);
        gpu.clear();
        if (!warned && __GWEN_DEV__ && drawable) {
          warned = true;
          log.warn("The three.js renderer has objects to draw but no active camera view.");
        }
        return;
      }
      for (const [index, view] of views.entries()) {
        const camera = cameras[index] ?? createCamera();
        cameras[index] = camera;
        camera.matrixWorldInverse.fromArray(view.viewMatrix);
        camera.matrixWorld.copy(camera.matrixWorldInverse).invert();
        camera.projectionMatrix.fromArray(view.projectionMatrix);
        camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
        const { x, y, width, height } = view.pixelRect;
        // gwen gives whole pixels. The canvas can have one more or less than the game.
        const w = endOf(x + width, rounded[0], canvas.width) - x;
        const end = endOf(y + height, rounded[1], canvas.height);
        const bottom = canvas.height - end;
        gpu.setViewport(x, bottom, w, end - y);
        gpu.setScissor(x, bottom, w, end - y);
        gpu.render(scene, camera);
        draws += 1;
      }
    },
  };
}
