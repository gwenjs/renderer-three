/**
 * What `#gwen/visual` links to when this renderer draws the looks of the game.
 *
 * @module
 */
import { onDisable, onEnable, useEntityId } from "#gwen/actor";
import { onCleanup } from "#gwen/core";
import { useService } from "#gwen/system";
import { getCurrentScope } from "@gwenjs/kit";
import { checkHexColor } from "@gwenjs/renderer-core";
import type { HexColor, VisualEntry, VisualStyle } from "@gwenjs/schema";
import "./augment.js";
import { looksOf } from "./looks.js";
import type { Paint, Quad } from "./looks.js";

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
  /** What the look puts in its rectangle. */
  paint(now: L): Paint;
}

const NOTHING: Paint = { size: [0, 0], tone: [0, 0, 0, 0], spot: [0, 0, 0, 0, 0] };

/** Draw one look at the actor being set up. Returns the function that changes it. */
function useLook<L extends VisualStyle>(
  name: string,
  look: L,
  { copy, paint }: Kind<L>,
): (change: Partial<L>) => void {
  const entity = useEntityId(name);
  const looks = looksOf(
    useService("renderer:three"),
    useService("transform:2d"),
    useService("viewportManager"),
    useService("screenService"),
  );
  const scope = getCurrentScope();
  let now = copy(look);
  let ended = false;
  /** Paused, as in its pool. The state of the scope does not say it while a modal covers the scene. */
  let parked = scope?.state === "dormant";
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
    quad.paint = paint(now);
    const [w, h] = quad.paint.size;
    quad.shown = visible && !parked && scope?.state !== "asleep";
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
  write();
  const park = (value: boolean): void => {
    parked = value;
    write();
  };
  onDisable(() => park(true));
  onEnable(() => park(false));
  scope?.onStateChange((state) => {
    if (state === "active" || state === "dormant") park(state === "dormant");
    else write();
  });
  return (change) => {
    if (ended) return;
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

/** Draws nothing yet. */
export const useImage: VisualEntry["useImage"] = () => ({ set() {} });

/** Loads nothing yet. */
export const preloadImage: VisualEntry["preloadImage"] = async () => {};
