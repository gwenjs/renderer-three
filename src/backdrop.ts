/**
 * The level of the game, drawn by this renderer: maps of tiles, behind and in front of the looks.
 *
 * @module
 */
import type { BackdropEntry } from "@gwenjs/schema";

export type {
  AssetRef,
  BackdropHandle,
  BackdropStyle,
  TileGrid,
  TilesHandle,
  TilesLook,
} from "@gwenjs/schema";

/** Draw a map of tiles. Call it in a scene, a system or an actor. */
export const useTiles: BackdropEntry["useTiles"] = () => ({ set() {} });
