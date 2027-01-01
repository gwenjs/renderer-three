import { useHook } from "#gwen/core";
import { definePlugin } from "@gwenjs/kit/plugin";
import type { BuildTilemapPhysicsChunksInput } from "@gwenjs/physics2d/tilemap";
import type { BackdropStyle, SceneryLook, TilesLook } from "@gwenjs/renderer-three/backdrop";
import type { BoxLook, ImageLook } from "@gwenjs/renderer-three/visual";
import {
  DoubleSide,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  OrthographicCamera,
  PlaneGeometry,
  ShaderMaterial,
  TextureLoader,
  WebGLRenderer,
  WebGLRenderTarget,
} from "three";
import type { Camera } from "three";

/** What one actor draws. A box is a look of `#gwen/visual`, at the place of the actor. */
export interface DecorProps {
  readonly tiles?: readonly TilesLook[];
  /** After the maps, for `set` too. */
  readonly scenery?: readonly SceneryLook[];
  readonly box?: BoxLook;
  readonly image?: ImageLook;
  readonly at?: readonly [x: number, y: number];
  readonly turn?: number;
  readonly scale?: number;
  /** The actor changes the first tile of each map after the call. */
  readonly spoil?: boolean;
}

/** A map that is drawn and that has collisions. */
export interface SolidLook extends TilesLook {
  readonly grid: BuildTilemapPhysicsChunksInput;
  readonly at: readonly [x: number, y: number];
}

/** One box of the collisions: its sides, in world units. */
export type Sides = readonly [x0: number, y0: number, x1: number, y1: number];

/** What the Playwright spec drives. */
export interface BackdropLab {
  /** Makes one actor. Its number, or the code and the message of what its factory threw. */
  add(props: DecorProps): Promise<number | string>;
  remove(id: number): void;
  move(id: number, x: number, y: number): void;
  /** Draws a map, and gives the same object to the collisions. Their boxes, with `at` as `origin`. */
  solid(look: SolidLook): Promise<readonly Sides[]>;
  /** Takes the actor of a pool, and gives it back. */
  take(props: DecorProps): Promise<number | string>;
  release(id: number): void;
  set(id: number, nth: number, change: Omit<BackdropStyle, "front">): void;
  /** Loads a picture before a map asks for it. */
  preload(url: string): Promise<void>;
  /** `code message` of what came on `engine.errors`. */
  errors(): readonly string[];
  /** The draw calls of the last picture, then the geometries, textures and programs on the card. */
  info(): readonly number[];
  /** Points the camera of a viewport. */
  look(x: number, y: number, zoom?: number, turn?: number, viewport?: string, tilt?: number): void;
  /** Points a camera with a perspective at (x, 0), from this distance. It can lean. */
  far(distance: number, lean?: number, x?: number, near?: number): void;
  /**
   * How the game draws the scene too. `scene`, `mesh`: with its own camera, before a view or in the middle
   * of it, as a mirror does. `copy`, `same`: in the middle, with a copy of the camera of the view, or with
   * this very camera, ten times nearer. `once`: one update of the scene for all the views.
   * `compile`: the programs are made before each picture, as a loading screen does.
   */
  redraw(how: "scene" | "mesh" | "copy" | "same" | "once" | "compile"): void;
  /** Draws the scene on a second canvas too, before or after gwen does. Its camera is at (0, 0). */
  twin(first: boolean): void;
  /** How many pixels of the second canvas are not those of the first. */
  apart(): number;
  /** Draws one picture over the whole view with three.js alone: the least that a picture costs. */
  plain(url: string): Promise<void>;
  /** The camera moves at each frame from now on. A map of 40 rows fills a view of 720 pixels. */
  drift(): void;
  /**
   * Waits until a change made now is whole on the screen. gwen draws a camera between its last two steps:
   * one step takes the change, the next one ends the move, and a pose can be one step late. So three steps,
   * then the picture. The number of pictures in it depends on the browser: Firefox draws 120 a second.
   */
  settle(): Promise<void>;
  /** No viewport has a camera. */
  blind(): void;
  /** Two viewports, `main` and `right`, half of the screen each. */
  split(): void;
  /** Goes to a scene that draws `scene` in its factory and `system` in a system of its own. */
  push(looks: { readonly scene: TilesLook; readonly system: TilesLook }): Promise<boolean>;
  /** Opens a modal scene over the level. */
  cover(): Promise<boolean>;
  /** Pauses one actor, as a game does. */
  hold(id: number): void;
  /** Lets the last one go on. It works while the level is covered. */
  goOn(): void;
  /** Leaves the scene on top: the cave or the modal. */
  back(): Promise<boolean>;
}

declare global {
  interface Window {
    backdropLab?: Partial<BackdropLab>;
  }
}

/** `step` runs at each frame. */
export const lab: Partial<BackdropLab> & { step?: () => void } = {};

/** Hands the lab to the spec, and points a flat camera at (0, 0). */
export default definePlugin(() => ({
  name: "backdrop:lab",
  setup(engine) {
    const cameras = engine.inject("cameraManager");
    lab.look = (x, y, zoom = 1, turn = 0, viewportId = "main", tilt = 0) =>
      cameras.set(viewportId, {
        worldTransform: { position: { x, y, z: 0 }, rotation: { x: tilt, y: 0, z: turn } },
        projection: { type: "orthographic", zoom, near: -1000, far: 1000 },
        viewportId,
        active: true,
        priority: 0,
      });
    lab.far = (z, lean = 0, x = 0, near = 1) =>
      cameras.set("main", {
        worldTransform: { position: { x, y: 0, z }, rotation: { x: lean, y: 0, z: 0 } },
        projection: { type: "perspective", fov: 1, near, far: 2000 },
        viewportId: "main",
        active: true,
        priority: 0,
      });
    lab.redraw = (how) => {
      const service = engine.inject("renderer:three");
      const { scene, renderViews } = service;
      if (how === "once") {
        scene.matrixWorldAutoUpdate = false;
        service.renderViews = (...given) => {
          scene.updateMatrixWorld();
          renderViews(...given);
        };
        return;
      }
      const target = new WebGLRenderTarget(64, 32);
      // It sees 40 by 20 units around (0, 0).
      const camera = new OrthographicCamera(-20, 20, -10, 10, -1000, 1000);
      let inside = false;
      const draw = (renderer: WebGLRenderer, seen: Camera = camera): void => {
        if (inside) return;
        inside = true;
        renderer.setRenderTarget(target);
        renderer.render(scene, seen);
        renderer.setRenderTarget(null);
        inside = false;
      };
      const { onBeforeRender } = scene;
      if (how === "compile") {
        let ahead = (): void => {};
        scene.onBeforeRender = (renderer, ...rest) => {
          ahead = () => void renderer.compile(scene, camera);
          onBeforeRender.call(scene, renderer, ...rest);
        };
        service.renderViews = (...given) => {
          ahead();
          renderViews(...given);
        };
        return;
      }
      if (how === "scene") {
        scene.onBeforeRender = (renderer, ...rest) => {
          draw(renderer);
          onBeforeRender.call(scene, renderer, ...rest);
        };
        return;
      }
      const mirror = new Mesh(
        new PlaneGeometry(1, 1),
        new MeshBasicMaterial({ colorWrite: false }),
      );
      mirror.frustumCulled = false;
      mirror.onBeforeRender = (renderer, _scene, view) => {
        if (how === "mesh") return draw(renderer);
        const lens = how === "copy" ? view.clone() : view;
        const before = lens.projectionMatrix.clone();
        lens.projectionMatrix.premultiply(new Matrix4().makeScale(10, 10, 1));
        draw(renderer, lens);
        lens.projectionMatrix.copy(before);
      };
      scene.add(mirror);
    };
    lab.twin = (before) => {
      const service = engine.inject("renderer:three");
      const { scene, renderViews } = service;
      const [first] = document.getElementsByTagName("canvas");
      if (first === undefined) throw new Error("no canvas");
      const other = new WebGLRenderer({ preserveDrawingBuffer: true });
      other.setSize(first.width, first.height, false);
      other.setClearColor(0x0000ff);
      const camera = new OrthographicCamera(-200, 200, -100, 100, -1000, 1000);
      service.renderViews = (...given) => {
        if (before) other.render(scene, camera);
        renderViews(...given);
        if (!before) other.render(scene, camera);
      };
      const read = (canvas: HTMLCanvasElement): Uint32Array => {
        const context = new OffscreenCanvas(first.width, first.height).getContext("2d");
        if (context === null) throw new Error("no 2D context");
        context.drawImage(canvas, 0, 0);
        return new Uint32Array(context.getImageData(0, 0, first.width, first.height).data.buffer);
      };
      lab.apart = () => {
        const pixels = read(other.domElement);
        return read(first).filter((pixel, i) => pixel !== pixels[i]).length;
      };
    };
    lab.plain = async (url) => {
      const plain = new ShaderMaterial({
        uniforms: { map: { value: await new TextureLoader().loadAsync(url) } },
        vertexShader:
          "varying vec2 at; void main() { at = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
        fragmentShader:
          "uniform sampler2D map; varying vec2 at; void main() { gl_FragColor = texture2D(map, at); }",
        transparent: true,
        depthTest: false,
        side: DoubleSide,
      });
      engine.inject("renderer:three").scene.add(new Mesh(new PlaneGeometry(4000, 4000), plain));
    };
    let frame = 0;
    lab.drift = () => {
      lab.step = () => lab.look?.(Math.sin((frame += 1) / 30) * 40, 0, 1.2);
    };
    let steps = 0;
    useHook("engine:update", () => void (steps += 1));
    lab.settle = async () => {
      const picture = () => new Promise((done) => requestAnimationFrame(done));
      const end = steps + 3;
      for (let n = 0; steps < end; n += 1) {
        if (n === 600) throw new Error(`The game made ${steps - end + 3} steps in ${n} pictures.`);
        await picture();
      }
      await picture();
      await picture();
    };
    lab.blind = () => cameras.clearFrame();
    lab.split = () => {
      const viewports = engine.inject("viewportManager");
      viewports.set("main", { x: 0, y: 0, width: 0.5, height: 1 });
      viewports.set("right", { x: 0.5, y: 0, width: 0.5, height: 1 });
    };
    engine.inject("renderer:three").scene.onBeforeRender = ({ info }) => {
      const { memory, programs, render } = info;
      lab.info = () => [render.calls, memory.geometries, memory.textures, programs?.length ?? 0];
    };
    lab.look(0, 0);
    window.backdropLab = lab;
  },
}));
