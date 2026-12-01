import { GwenError, RENDERER_CONTRACT_VERSION } from "@gwenjs/schema";
import type { IGwenLogger, LayerDef } from "@gwenjs/schema";
import { Scene, WebGLRenderer } from "three";
import { GwenRendererThreeError, RendererThreeErrorCodes } from "./errors.js";
import type { RendererLike, ThreeRendererOptions, ThreeRendererService } from "./types.js";

/** Build the surface service of one engine. All state lives in this closure. */
export function createThreeService(
  log: IGwenLogger,
  options: ThreeRendererOptions,
): ThreeRendererService {
  const layerName = options.layer ?? "world";
  const layers: Record<string, LayerDef> = options.layers ?? {
    [layerName]: { order: options.order ?? 0, coordinate: "world" },
  };
  const scene = new Scene();
  let canvas: HTMLCanvasElement | undefined;
  let gpu: RendererLike | undefined;
  let size: readonly [number, number, number] | undefined;

  const applySize = (): void => {
    if (canvas === undefined || gpu === undefined || size === undefined) return;
    const [width, height, dpr] = size;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    gpu.setSize(canvas.width, canvas.height, false);
  };

  return {
    name: "renderer:three",
    contractVersion: RENDERER_CONTRACT_VERSION,
    kind: "surface",
    layers,
    scene,
    mount(container) {
      if (canvas !== undefined) return;
      const element = container.ownerDocument.createElement("canvas");
      element.style.width = "100%";
      element.style.height = "100%";
      container.appendChild(element);
      gpu = (
        options.createRenderer ??
        ((target) => new WebGLRenderer({ canvas: target, antialias: options.antialias ?? false }))
      )(element);
      canvas = element;
      gpu.setPixelRatio(1);
      gpu.setScissorTest(true);
      gpu.setClearColor(options.clearColor ?? 0x000000);
      applySize();
    },
    unmount() {
      if (canvas === undefined) return;
      gpu?.dispose();
      gpu?.forceContextLoss();
      canvas.remove();
      canvas = undefined;
      gpu = undefined;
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
    renderViews() {},
  };
}
