import type { ShaderMaterial } from "three";
import { LinearFilter, Texture } from "three";
import { lookMaterial } from "./looks.js";
import type { ThreeRendererService } from "./types.js";

/**
 * `spot` counts the copies of the part, and `cut` is the part in pixels of the file. A copy never
 * reads outside of the part: not even half a pixel, which the filter mixes with the next one.
 */
const PICTURE = `vec2 at = fract(vSpot.xy) * vCut.zw;
at = mix(clamp(at, vec2(.5), vCut.zw - .5), floor(at) + .5, vSpot.z);
gl_FragColor = texture2D(map, (vCut.xy + at) / vec2(textureSize(map, 0))) * vec4(vTone.rgb, 1.) * vTone.a;`;

const materials = /* @__PURE__ */ new WeakMap<
  ThreeRendererService,
  Map<HTMLImageElement, ShaderMaterial>
>();

/** The files of `service`. Their textures leave the GPU when the renderer leaves the page. */
function filesOf(service: ThreeRendererService): Map<HTMLImageElement, ShaderMaterial> {
  const found = materials.get(service);
  if (found !== undefined) return found;
  const files = new Map<HTMLImageElement, ShaderMaterial>();
  materials.set(service, files);
  const unmount = service.unmount;
  service.unmount = () => {
    for (const material of files.values()) {
      material.uniforms.map?.value.dispose();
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
): ShaderMaterial {
  const files = filesOf(service);
  const found = files.get(source);
  if (found !== undefined) return found;
  const map = new Texture(source);
  map.flipY = false;
  map.generateMipmaps = false;
  map.minFilter = LinearFilter;
  // The filter mixes the clear pixels as CSS does: with no colour.
  map.premultiplyAlpha = true;
  map.needsUpdate = true;
  const made = lookMaterial(PICTURE, map);
  files.set(source, made);
  return made;
}
