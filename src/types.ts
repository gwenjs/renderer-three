import type { EntityId, LayerDef, SurfaceRendererService } from "@gwenjs/schema";
import type { ResourceCounts } from "./dispose.js";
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
  bind<T extends Object3D = Object3D>(
    entity: EntityId,
    pose?: ThreeActorOptions<T>["pose"],
  ): ThreeActorHandle<T>;
  /**
   * The use counts of the GPU resources (geometries, materials, textures) of the attached objects.
   * `useThree()` retains and releases through it, so a shared resource is disposed once, with its last user.
   */
  readonly resources: ResourceCounts;
}

/** Options of {@link useThreeObject}. */
export interface ThreeObjectOptions {
  /** Default `true`: at scope end, dispose the geometries, materials and textures nobody else uses. */
  dispose?: boolean;
}

/** Handle returned by {@link useThreeObject}. */
export interface ThreeObjectHandle<T extends Object3D = Object3D> {
  readonly object: T;
  /** Take the object out of the scene. Nothing is disposed. */
  remove(): void;
  /** Take the object out of the scene and dispose the resources nobody else uses. */
  dispose(): void;
}

/** Declaration merged into `GwenProvides` by `augment.ts`. */
export interface ThreeRendererProvides {
  "renderer:three": ThreeRendererService;
}

/** Options of {@link useThree}. `T` is the type of the attached object; the default is any `Object3D`. */
export interface ThreeActorOptions<T extends Object3D = Object3D> {
  /**
   * Default `"transform3d"`: the pose read through `transform:3d`. `"transform2d"` reads `transform:2d`.
   * A function places `anchor`, the group that holds the attached `object`, once per render. The pose
   * always places the anchor: the object keeps its own local transform as an offset from it.
   */
  pose?: "transform3d" | "transform2d" | ((anchor: Object3D, object: T) => void);
  /**
   * Default `true`: when the actor ends, the geometries, materials and textures of the attached object
   * are disposed, once no other attached object uses them. `false`: the object is only detached.
   */
  dispose?: boolean;
}

/** Handle returned by {@link useThree}. `T` is the type of the attached object. */
export interface ThreeActorHandle<T extends Object3D = Object3D> {
  /**
   * Put `object` in a group of the scene and pose that group. The object is never written: its own
   * local position, rotation and scale stay an offset from the pose of the entity.
   */
  attach(object: T): void;
  /** Remove the object and its group from the scene. The object is not disposed. */
  detach(): void;
  /** Detach the object and dispose the resources no other attached object uses. */
  dispose(): void;
  /** The attached object itself, not its group. */
  readonly object: T | null;
}
