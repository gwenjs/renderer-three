import { useActor } from "#gwen/actor";
import { defineScene, onEnter } from "#gwen/scene";
import { useService } from "#gwen/system";
import {
  BufferAttribute,
  BufferGeometry,
  Mesh,
  MeshBasicMaterial,
} from "@gwenjs/renderer-three/three";
import type { TransformRef2D } from "@gwenjs/schema";
import { Mover } from "../actors/mover.js";
import type { Draw } from "../actors/mover.js";

const COUNT = 1000;

/** 1,000 actors that move, drawn in the way the address asks for: `/?boxes`, `/?images`, `/?each` or `/?one`. */
export const Crowd = defineScene("crowd", () => {
  const movers = useActor(Mover);
  const poses = useService("transform:2d");
  const { scene } = useService("renderer:three");
  useService("cameraManager").set("main", {
    worldTransform: { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 } },
    projection: { type: "orthographic", zoom: 1, near: -1000, far: 1000 },
    viewportId: "main",
    active: true,
    priority: 0,
  });
  const asked = location.search.slice(1);
  const draw: Draw = asked === "each" || asked === "one" || asked === "images" ? asked : "boxes";

  /** The least code that draws the same squares: one mesh, no order, no colour, no size. */
  const drawAll = (refs: readonly TransformRef2D[]): void => {
    const geometry = new BufferGeometry();
    const corners = new BufferAttribute(new Float32Array(COUNT * 12), 3);
    geometry.setAttribute("position", corners);
    geometry.setIndex(refs.flatMap((_, i) => [0, 2, 1, 1, 2, 3].map((corner) => i * 4 + corner)));
    const paint = new MeshBasicMaterial({
      color: 0x00ff00,
      side: 2,
      transparent: true,
      forceSinglePass: true,
    });
    const mesh = new Mesh(geometry, paint);
    mesh.frustumCulled = false;
    const at = { x: 0, y: 0, rotation: 0, scaleX: 1, scaleY: 1 };
    mesh.updateMatrixWorld = () => {
      let v = 0;
      for (const ref of refs) {
        poses.read(ref, at);
        const [cos, sin] = [Math.cos(at.rotation) * 2, Math.sin(at.rotation) * 2];
        corners.setXYZ(v, at.x - cos + sin, at.y - sin - cos, 0);
        corners.setXYZ(v + 1, at.x + cos + sin, at.y + sin - cos, 0);
        corners.setXYZ(v + 2, at.x - cos - sin, at.y - sin + cos, 0);
        corners.setXYZ(v + 3, at.x + cos - sin, at.y + sin + cos, 0);
        v += 4;
      }
      corners.needsUpdate = true;
      const from = performance.now();
      while (performance.now() - from < 8);
    };
    scene.add(mesh);
  };

  onEnter(() => {
    const ids = Array.from({ length: COUNT }, (_, index) => movers.spawn({ index, draw }));
    if (draw === "one") drawAll(ids.map((id) => poses.track(id)));
  });
});
