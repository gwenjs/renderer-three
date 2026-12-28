import type { RenderView, ScreenInfoStore, ViewportStore } from "@gwenjs/schema";
import { Matrix4 } from "three";
import type { ThreeRendererService } from "./types.js";

/** How far in front of and behind the actors the flat view sees, as the camera of `@gwenjs/camera2d`. */
const DEPTH = 1000;

/** While no camera is active, draw each viewport from (0, 0) at zoom 1, with y down. */
export function drawWithoutCamera(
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
    if (seen.length > 0) return draw(seen, alpha);
    views.length = 0;
    for (const { id, region } of viewports.getAll().values()) {
      const { pixels, dpr } = screen.getOrCreateInfo(id);
      const { width, height } = pixels;
      if (width <= 0 || height <= 0) continue;
      const view = viewOf(id);
      const [w, h] = [width / 2, height / 2];
      view.projectionMatrix.set(projection.makeOrthographic(-w, w, -h, h, -DEPTH, DEPTH).elements);
      view.pixelRect.x = (region.x / region.width) * width * dpr;
      view.pixelRect.y = (region.y / region.height) * height * dpr;
      view.pixelRect.width = width * dpr;
      view.pixelRect.height = height * dpr;
      views.push(view);
    }
    draw(views, alpha);
  };
}
