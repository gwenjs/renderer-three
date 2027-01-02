import { createCanvasBox, UnknownLayerError } from "@gwenjs/renderer-core";
import type { CanvasBox } from "@gwenjs/renderer-core";
import { RENDERER_CONTRACT_VERSION } from "@gwenjs/schema";
import type { IGwenLogger, LayerDef, RenderView } from "@gwenjs/schema";
import { Scene, WebGLRenderer } from "three";
import { createBindings } from "./bindings.js";
import type { PoseReaders } from "./bindings.js";
import { createResourceCounts, disposeSceneResources } from "./dispose.js";
import type { Disposable } from "./dispose.js";
import { GwenRendererThreeError, RendererThreeErrorCodes } from "./errors.js";
import type { RendererLike, ThreeRendererOptions, ThreeRendererService } from "./types.js";
import { ViewCamera } from "./view-camera.js";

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
  const cameras: ViewCamera[] = [];
  const turn = { free: true };
  let canvas: HTMLCanvasElement | undefined;
  let gpu: RendererLike | undefined;
  let size: readonly [number, number, number] | undefined;
  let box: CanvasBox | undefined;
  let warned = false;
  /** three.js forgets both when the browser gives back a graphics context that it had taken away. */
  const prepare = (): void => {
    gpu?.setScissorTest(true);
    gpu?.setClearColor(options.clearColor ?? 0x000000);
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
      gpu.setPixelRatio(1);
      prepare();
      // After the listener of three.js, which is the first one.
      element.addEventListener("webglcontextrestored", prepare);
      box = createCanvasBox(element, (width, height) => gpu?.setSize(width, height, false));
      if (size !== undefined) box.resize(...size);
    },
    unmount() {
      if (canvas === undefined) return;
      bindings.showAll();
      disposeSceneResources(scene, (item) => disposedAt.get(item) === draws);
      bindings.clear();
      box?.stop();
      box = undefined;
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
      box?.resize(width, height, dpr);
    },
    getLayerElement(name) {
      if (!Object.hasOwn(layers, name))
        throw new UnknownLayerError(name, "renderer:three", Object.keys(layers));
      if (canvas === undefined) {
        throw new GwenRendererThreeError(
          RendererThreeErrorCodes.NOT_MOUNTED,
          "The three.js canvas is not in the page: the renderer is not mounted.",
          { composable: "ThreeRendererService.getLayerElement" },
        );
      }
      return canvas;
    },
    renderViews(views: readonly RenderView[]) {
      if (canvas === undefined || gpu === undefined || box === undefined) return;
      box.beginPicture();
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
      turn.free = true;
      for (const [index, view] of views.entries()) {
        const camera = cameras[index] ?? new ViewCamera(turn);
        cameras[index] = camera;
        camera.matrixWorldInverse.fromArray(view.viewMatrix);
        camera.matrixWorld.copy(camera.matrixWorldInverse).invert();
        camera.projectionMatrix.fromArray(view.projectionMatrix);
        camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
        const { x, y, width, height } = view.pixelRect;
        // gwen gives whole pixels. The canvas can have one or two more or less than the game.
        const w = box.endX(x + width) - x;
        const end = box.endY(y + height);
        const bottom = canvas.height - end;
        camera.clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
        [camera.width, camera.height] = [w, end - y];
        gpu.setViewport(x, bottom, w, end - y);
        gpu.setScissor(x, bottom, w, end - y);
        camera.due = true;
        gpu.render(scene, camera);
        draws += 1;
      }
    },
  };
}
