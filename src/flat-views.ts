import { writeViewportRect } from "@gwenjs/renderer-core";
import type { GwenPluginEngine, RenderView, ScreenInfoStore, ViewportStore } from "@gwenjs/schema";
import { Matrix4 } from "three";
import type { ThreeRendererService } from "./types.js";

/** How far in front of and behind the actors the flat view sees, as the camera of `@gwenjs/camera2d`. */
const DEPTH = 1000;

/** Draw each viewport that no active camera sees from (0, 0) at zoom 1, with y down. */
export function drawWithoutCamera(
  engine: Pick<GwenPluginEngine, "tryInject">,
  service: ThreeRendererService,
  viewports: ViewportStore,
  screen: ScreenInfoStore,
): void {
  const flat = new Map<string, RenderView>();
  const projection = new Matrix4();
  const viewOf = (viewportId: string): RenderView => {
    const found = flat.get(viewportId);
    if (found !== undefined) return found;
    const made: RenderView = {
      viewportId,
      eye: "none",
      viewMatrix: new Float32Array(projection.identity().elements),
      projectionMatrix: new Float32Array(16),
      pixelRect: { x: 0, y: 0, width: 0, height: 0 },
    };
    flat.set(viewportId, made);
    return made;
  };
  const views: RenderView[] = [];
  const draw = service.renderViews;
  service.renderViews = (seen, alpha) => {
    views.length = 0;
    for (const { id } of viewports.getAll().values()) {
      // In the order of the viewports: a small one over a big one is drawn after it.
      const before = views.length;
      for (const view of seen) if (view.viewportId === id) views.push(view);
      if (views.length > before) continue;
      const { width, height } = screen.getOrCreateInfo(id).pixels;
      if (width <= 0 || height <= 0) continue;
      const view = viewOf(id);
      const [w, h] = [width / 2, height / 2];
      view.projectionMatrix.set(projection.makeOrthographic(-w, w, -h, h, -DEPTH, DEPTH).elements);
      writeViewportRect(engine, id, view.pixelRect);
      views.push(view);
    }
    draw(views, alpha);
  };
}
