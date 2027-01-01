import type { Picture } from "@gwenjs/renderer-core";
import type { ShaderMaterial } from "three";
import { LinearFilter, Texture, Vector2 } from "three";
import { lookMaterial } from "./looks.js";
import type { ThreeRendererService } from "./types.js";

/**
 * `spot` counts the copies of the part, and `cut` is the part in pixels of the file. A copy never
 * reads outside of the part: not even half a texel, which the filter mixes with the next one. A
 * texel is more than one pixel when three.js shrinks a file that is over the limit of the GPU.
 */
const PICTURE = `uniform sampler2D map; uniform vec2 size;
void main() { vec2 at = fract(vSpot.xy) * vCut.zw; vec2 edge = min(.5 * size / vec2(textureSize(map, 0)), .5 * vCut.zw);
at = mix(clamp(at, edge, vCut.zw - edge), floor(at) + .5, vSpot.z);
gl_FragColor = texture2D(map, (vCut.xy + at) / size) * vec4(vTone.rgb, 1.) * vTone.a; }`;

/** The pictures whose failure was told: one report for each request, whatever the number of looks. */
export const told = /* @__PURE__ */ new WeakSet<Picture>();

/** What draws a file, and its texture. */
interface FileMaterial {
  readonly material: ShaderMaterial;
  readonly map: Texture;
}

/** By shader, then by file. */
const materials = /* @__PURE__ */ new WeakMap<
  ThreeRendererService,
  Map<string, Map<HTMLImageElement, FileMaterial>>
>();

/** The files that `shader` draws on `service`. Their textures leave the GPU when the renderer leaves the page. */
function filesOf(
  service: ThreeRendererService,
  shader: string,
): Map<HTMLImageElement, FileMaterial> {
  const shaders = materials.get(service) ?? new Map<string, Map<HTMLImageElement, FileMaterial>>();
  materials.set(service, shaders);
  const found = shaders.get(shader);
  if (found !== undefined) return found;
  const files = new Map<HTMLImageElement, FileMaterial>();
  shaders.set(shader, files);
  const unmount = service.unmount;
  service.unmount = () => {
    for (const { material, map } of files.values()) {
      map.dispose();
      material.dispose();
    }
    unmount();
  };
  return files;
}

/** The material that draws `source`: one texture for each file, whatever the number of looks. */
export function pictureMaterial(
  service: ThreeRendererService,
  source: HTMLImageElement,
  shader = PICTURE,
): FileMaterial {
  const files = filesOf(service, shader);
  const found = files.get(source);
  if (found !== undefined) return found;
  const map = new Texture(source);
  map.flipY = false;
  map.generateMipmaps = false;
  map.minFilter = LinearFilter;
  // The filter mixes the clear pixels as CSS does: with no colour.
  map.premultiplyAlpha = true;
  map.needsUpdate = true;
  const material = lookMaterial(shader, {
    map: { value: map },
    size: { value: new Vector2(source.naturalWidth, source.naturalHeight) },
  });
  const made = { material, map };
  files.set(source, made);
  return made;
}
