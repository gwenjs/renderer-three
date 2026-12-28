import { useHudText } from "#gwen/hud";
import { use2DCamera } from "@gwenjs/camera2d";
import { useActor } from "#gwen/actor";
import { defineScene, onEnter } from "#gwen/scene";
import { useService } from "#gwen/system";
import { DoubleSide, Mesh, MeshBasicMaterial, PlaneGeometry } from "@gwenjs/renderer-three/three";
import { Hero } from "../actors/hero.js";

/** A hero that the camera follows at zoom 2, between two objects 100 units behind and in front. */
export const World = defineScene("world", () => {
  const heroes = useActor(Hero);
  const { scene } = useService("renderer:three");
  const camera = use2DCamera({ zoom: 2, position: { x: 0, y: 0 } });
  useHudText("score", "top-left").set("SCORE 12");
  onEnter(() => {
    camera.follow(heroes.spawn({ x: 500, y: 300 }), { lerp: 1 });
    for (const [x, z, color] of [
      [560, -100, 0x0000ff],
      [440, 100, 0xff0000],
    ] as const) {
      const material = new MeshBasicMaterial({ color, side: DoubleSide });
      const mesh = new Mesh(new PlaneGeometry(20, 20), material);
      mesh.position.set(x, 300, z);
      scene.add(mesh);
    }
  });
});
