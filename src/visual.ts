/**
 * What `#gwen/visual` links to when this renderer draws the looks of the game.
 *
 * @module
 */
import { onDisable, onEnable, useEntityId } from "#gwen/actor";
import { onCleanup } from "#gwen/core";
import { useService } from "#gwen/system";
import { getCurrentScope } from "@gwenjs/kit";
import type { HexColor, VisualEntry, VisualStyle } from "@gwenjs/schema";
import "./augment.js";
import { looksOf } from "./looks.js";
import type { Quad } from "./looks.js";

export type { BoxLook, HexColor, VisualHandle, VisualStyle } from "@gwenjs/schema";

/** A `BoxLook` whose colour was checked at the call. */
interface Box extends VisualStyle {
  readonly w: number;
  readonly h: number;
  readonly color: HexColor;
  readonly round?: boolean;
}

/** A copy that shares nothing with the object of the game. */
const copyOf = ({ anchor: [x, y] = [0.5, 0.5], ...look }: Box): Box => ({
  ...look,
  anchor: [x, y],
});

/** `#rgb` or `#rrggbb` as three numbers from 0 to 1. */
function rgbOf(hex: HexColor): [r: number, g: number, b: number] {
  const long = hex.length === 4 ? hex.replace(/\w/g, "$&$&") : hex;
  const value = Number.parseInt(long.slice(1, 7), 16);
  return [(value >> 16) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
}

/** Draw a box of one colour at the actor being set up. Call it in the factory of the actor. */
export const useBox: VisualEntry["useBox"] = (look) => {
  const entity = useEntityId("useBox");
  const looks = looksOf(
    useService("renderer:three"),
    useService("transform:2d"),
    useService("viewportManager"),
    useService("screenService"),
  );
  const scope = getCurrentScope();
  let now = copyOf(look);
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
    tone: [0, 0, 0, 0],
    round: false,
  };
  const write = (): void => {
    if (ended) return;
    const { w, h, anchor = [0.5, 0.5], opacity = 1, visible = true, order = 0 } = now;
    quad.shown = visible && !parked && scope?.state !== "asleep";
    quad.sides = [-anchor[0] * w, -anchor[1] * h, (1 - anchor[0]) * w, (1 - anchor[1]) * h];
    quad.tone = [...rgbOf(now.color), opacity];
    quad.round = now.round === true;
    looks.change(quad, order);
  };
  looks.add(quad);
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
  onCleanup(() => {
    ended = true;
    looks.drop(quad);
    looks.poses.release(quad.ref);
  });
  return {
    set(change) {
      now = copyOf({ ...now, ...change });
      write();
    },
  };
};
