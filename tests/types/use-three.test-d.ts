import type { EntityId } from "@gwenjs/schema";
import type { Mesh, Object3D } from "three";
import { expectTypeOf, test } from "vitest";
import type { ThreeActorHandle, ThreeRendererService } from "../../src/types.js";
import { useThree } from "../../src/use-three.js";

declare const service: ThreeRendererService;
declare const entity: EntityId;

test("a pose callback reads the attached object with its own type", () => {
  useThree<Mesh>({
    pose: (anchor, mesh) => {
      expectTypeOf(anchor).toEqualTypeOf<Object3D>();
      expectTypeOf(mesh).toEqualTypeOf<Mesh>();
      expectTypeOf(mesh.material).toEqualTypeOf<Mesh["material"]>();
    },
  });
});

test("the handle carries the attached object type end to end", () => {
  const handle = useThree<Mesh>();
  expectTypeOf(handle).toEqualTypeOf<ThreeActorHandle<Mesh>>();
  expectTypeOf(handle.attach).parameter(0).toEqualTypeOf<Mesh>();
  expectTypeOf(handle.object).toEqualTypeOf<Mesh | null>();
  // @ts-expect-error a plain Object3D is not a Mesh
  handle.attach({} as Object3D);
});

test("the service binds a pose callback of the attached object type", () => {
  const handle = service.bind(entity, (_anchor: Object3D, mesh: Mesh) => void mesh.material);
  expectTypeOf(handle).toEqualTypeOf<ThreeActorHandle<Mesh>>();
});

test("the object type defaults to Object3D", () => {
  const handle = useThree();
  expectTypeOf(handle).toEqualTypeOf<ThreeActorHandle<Object3D>>();
});
