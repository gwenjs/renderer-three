/**
 * What `#gwen/visual` links to when this renderer draws the looks of the game.
 *
 * @module
 */
import { useEntityId } from "#gwen/actor";
import { onCleanup, useEngine } from "#gwen/core";
import { useService } from "#gwen/system";
import {
  checkHexColor,
  checkLook,
  getPictureName,
  pictureOf,
  RendererErrorCodes,
  useOwnerVisibility,
} from "@gwenjs/renderer-core";
import type { Picture } from "@gwenjs/renderer-core";
import type { HexColor, ImageLook, VisualEntry, VisualStyle } from "@gwenjs/schema";
import "./augment.js";
import { looksOf } from "./looks.js";
import type { Paint, Quad } from "./looks.js";
import { pictureMaterial, told } from "./pictures.js";
import type { ThreeRendererService } from "./types.js";
import { vectorOf } from "./vectors.js";
import type { Vector } from "./vectors.js";

export type {
  AssetRef,
  BoxLook,
  HexColor,
  ImageLook,
  VisualHandle,
  VisualStyle,
} from "@gwenjs/schema";

/** A `BoxLook` whose colour was checked at the call. */
interface Box extends VisualStyle {
  readonly w: number;
  readonly h: number;
  readonly color: HexColor;
  readonly round?: boolean;
}

/** An `ImageLook` whose tint was checked at the call. */
interface Image extends Omit<ImageLook, "tint"> {
  readonly tint?: HexColor | undefined;
}

/** `#rgb` or `#rrggbb` as three numbers from 0 to 1. */
function rgbOf(hex: HexColor): [r: number, g: number, b: number] {
  const long = hex.length === 4 ? hex.replace(/\w/g, "$&$&") : hex;
  const value = Number.parseInt(long.slice(1, 7), 16);
  return [(value >> 16) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
}

/** What draws one kind of look. */
interface Kind<L extends VisualStyle> {
  /** Refuse a wrong look, and copy it: it shares nothing with the object of the game. */
  copy(look: L): L;
  /** What `now` puts in its rectangle. `undefined`: nothing is drawn. `write` paints again later. */
  paint(now: L, service: ThreeRendererService, write: () => void): Paint | undefined;
}

const NOTHING: Paint = { size: [0, 0], tone: [0, 0, 0, 0], spot: [0, 0, 0, 0, 0] };

/** Draw one look at the actor being set up. Returns the function that changes it. */
function useLook<L extends VisualStyle>(
  name: "useBox" | "useImage",
  look: L,
  { copy, paint }: Kind<L>,
): (change: Partial<L>) => void {
  const entity = useEntityId(name);
  checkLook(name, look);
  const service = useService("renderer:three");
  const looks = looksOf(
    useEngine(name),
    service,
    useService("transform:2d"),
    useService("viewportManager"),
    useService("screenService"),
  );
  let now = copy(look);
  let ended = false;
  /** Its actor is on the screen: not in its pool, not paused, and its scene does not sleep. */
  let present = false;
  const quad: Quad = {
    entity,
    ref: looks.poses.track(entity),
    rank: looks.nextRank(),
    order: look.order ?? 0,
    shown: false,
    sides: [0, 0, 0, 0],
    paint: NOTHING,
  };
  const write = (): void => {
    if (ended) return;
    const { anchor: [x, y] = [0.5, 0.5], visible = true, order = 0 } = now;
    const painted = paint(now, service, write);
    quad.paint = painted ?? NOTHING;
    const [w, h] = quad.paint.size;
    quad.shown = painted !== undefined && visible && present;
    quad.sides = [-x * w, -y * h, (1 - x) * w, (1 - y) * h];
    looks.change(quad, order);
  };
  looks.add(quad);
  // Before the first `write`: a look that cannot be painted leaves nothing behind.
  onCleanup(() => {
    ended = true;
    looks.drop(quad);
    looks.poses.release(quad.ref);
  });
  useOwnerVisibility(name, (shown) => {
    present = shown;
    write();
  });
  return (change) => {
    if (ended) return;
    checkLook(name, change);
    now = copy({ ...now, ...change });
    write();
  };
}

const BOX: Kind<Box> = {
  copy({ anchor: [x, y] = [0.5, 0.5], ...look }) {
    checkHexColor(look.color);
    return { ...look, anchor: [x, y] };
  },
  paint: ({ w, h, color, opacity = 1, round }) => ({
    size: [w, h],
    tone: [...rgbOf(color), opacity],
    spot: [-1, -1, 1, 1, round === true ? 1 : 0],
  }),
};

/** Draw a box of one colour at the actor being set up. Call it in the factory of the actor. */
export const useBox: VisualEntry["useBox"] = (look) => ({ set: useLook<Box>("useBox", look, BOX) });

function copyOfImage({ anchor: [x, y] = [0.5, 0.5], frame, repeat, ...look }: Image): Image {
  if (look.tint !== undefined) checkHexColor(look.tint);
  return {
    ...look,
    anchor: [x, y],
    ...(frame && { frame: [frame[0], frame[1], frame[2], frame[3]] }),
    ...(repeat && { repeat: [repeat[0], repeat[1]] }),
  };
}

/** The size in world units: a side that the game never gave comes from the part, or from one copy. */
function sizeOf({ w, h, repeat }: Image, fw: number, fh: number): readonly [w: number, h: number] {
  if (repeat !== undefined) return [w ?? repeat[0], h ?? repeat[1]];
  return [w ?? (h === undefined ? fw : (h * fw) / fh), h ?? (w === undefined ? fh : (w * fh) / fw)];
}

/** From one side of the box to the other, in copies. Never on the edge: there, a copy starts again. */
function copies(count: number, flip = false): readonly [from: number, to: number] {
  const inset = count * 1e-5;
  return flip ? [count - inset, inset] : [inset, count - inset];
}

/** Draw a picture, or a part of it, at the actor being set up. Call it in the factory of the actor. */
export const useImage: VisualEntry["useImage"] = (look) => {
  // First: outside of an actor, its error is the one of `useBox`.
  useEntityId("useImage");
  const engine = useEngine("useImage");
  // Fixed for the life of the look.
  const hard = look.pixelated === true ? 1 : 0;
  let url: string | undefined;
  let picture: Picture | undefined;
  let live = true;
  /** The file that is drawn, what it is when it is an SVG, and the same when its texture grows for this look. */
  let drawn: HTMLImageElement | undefined;
  let vector: Vector | undefined;
  let held: Vector | undefined;

  const ask = (image: Image["image"], write: () => void): Picture => {
    const asked = pictureOf(engine, image);
    if (asked.source !== undefined) return asked;
    asked.ready.then(
      // Paints the picture of now, which may be another one since.
      write,
      (error: unknown) => {
        if (!live || told.has(asked)) return;
        told.add(asked);
        engine.errors.emit({
          level: "error",
          code: RendererErrorCodes.IMAGE_LOAD_FAILED,
          message: `The picture "${getPictureName(image)}" is not drawn.`,
          source: "@gwenjs/renderer-three",
          error,
          context: { url: image.url },
        });
      },
    );
    return asked;
  };

  const set = useLook<Image>("useImage", look, {
    copy: copyOfImage,
    paint(now, service, write) {
      if (picture === undefined || now.image.url !== url) {
        url = now.image.url;
        picture = ask(now.image, write);
      }
      const { source } = picture;
      if (source !== drawn) {
        held?.release();
        drawn = source;
        vector = source && vectorOf(service, source);
        held = hard === 1 ? undefined : vector;
        held?.hold();
      }
      if (source === undefined) return undefined;
      const { frame = [0, 0, source.naturalWidth, source.naturalHeight], repeat } = now;
      const [w, h] = sizeOf(now, frame[2], frame[3]);
      const copy = repeat ?? [w, h];
      if (!(Math.min(frame[2], frame[3], w, h, ...copy) > 0)) return undefined;
      const [x0, x1] = copies(w / copy[0], now.flipX);
      const [y0, y1] = copies(h / copy[1], now.flipY);
      return {
        size: [w, h],
        tone: [...rgbOf(now.tint ?? "#fff"), now.opacity ?? 1],
        spot: [x0, y0, x1, y1, hard],
        cut: frame,
        picture: (vector ?? pictureMaterial(service, source)).material,
        vector: held,
      };
    },
  });
  onCleanup(() => {
    live = false;
    held?.release();
  });
  return { set };
};

/** Load a picture before a look draws it: it is there from its first frame. */
export const preloadImage: VisualEntry["preloadImage"] = async (image) =>
  pictureOf(useEngine("preloadImage"), image).ready;
