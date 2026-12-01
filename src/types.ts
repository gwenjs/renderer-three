import type { EntityId, LayerDef, SurfaceRendererService } from "@gwenjs/schema";
import type { Object3D, Scene, WebGLRenderer } from "three";

/** The GPU seam: the subset of `WebGLRenderer` the plugin calls. A stub implements it in tests. */
export type RendererLike = Pick<
  WebGLRenderer,
  | "setPixelRatio"
  | "setSize"
  | "setViewport"
  | "setScissor"
  | "setScissorTest"
  | "setClearColor"
  | "clear"
  | "render"
  | "dispose"
  | "forceContextLoss"
>;

/** Options of {@link ThreeRendererPlugin}. */
export interface ThreeRendererOptions {
  layer?: string;
  order?: number;
  layers?: Record<string, LayerDef>;
  antialias?: boolean;
  clearColor?: number;
  /** Test and host seam. A function: not configurable from `gwen.config.ts`. */
  createRenderer?: (canvas: HTMLCanvasElement) => RendererLike;
}

/** The serialisable subset of {@link ThreeRendererOptions} (`gwen.config.ts` `rendererThree`). */
export type ThreeRendererModuleOptions = Pick<
  ThreeRendererOptions,
  "layer" | "order" | "antialias" | "clearColor"
>;

/** Service provided under the key `renderer:three`. */
export interface ThreeRendererService extends SurfaceRendererService {
  readonly name: "renderer:three";
  /** Exists from construction; lights and static objects go here. */
  readonly scene: Scene;
  /** Bind `entity` to one object. `useThree()` calls it for the current actor. */
  bind(entity: EntityId, pose?: ThreeActorOptions["pose"]): ThreeActorHandle;
}

/** Declaration merged into `GwenProvides` by `augment.ts`. */
export interface ThreeRendererProvides {
  "renderer:three": ThreeRendererService;
}

/** Options of {@link useThree}. */
export interface ThreeActorOptions {
  /** Default `"transform3d"`: the pose read through `transform:3d`. `"transform2d"` reads `transform:2d`. */
  pose?: "transform3d" | "transform2d" | ((object: Object3D) => void);
}

/** Handle returned by {@link useThree}. */
export interface ThreeActorHandle {
  attach(object: Object3D): void;
  detach(): void;
  readonly object: Object3D | null;
}
