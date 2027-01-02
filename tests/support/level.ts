/** Drives the game of `fixtures/app-2d-backdrop`, and compares its pixels with the data of a map. */
import type { Page } from "@playwright/test";
import type { SceneryLook, TileGrid, TilesLook } from "@gwenjs/renderer-three/backdrop";
import type { BackdropLab } from "../../fixtures/app-2d-backdrop/src/plugins/lab.js";
import { png } from "./png.js";

/** The game, built for production, then for development. */
export const PROD = "http://127.0.0.1:4178/";
export const DEV = "http://127.0.0.1:4179/";

/** 16 tiles. Each pixel says its tile, from 1, then its place in the tile. */
const sheetOf = (across: number, size: number): Buffer =>
  png(across * size, (16 / across) * size, (x, y) => [
    (Math.floor(y / size) * across + Math.floor(x / size) + 1) * 15,
    (x % size) * 16,
    (y % size) * 16,
    255,
  ]);
const SHEET = sheetOf(4, 16);
/** The pictures that a game can ask for. The second one has sides that are no multiple of 16. */
const FILES: Record<string, Buffer> = {
  "sheet.png": SHEET,
  "slow.png": SHEET,
  "small.png": sheetOf(8, 6),
  "one.png": png(16, 16, () => [15, 0, 0, 255]),
  "odd.png": png(40, 20, () => [255, 255, 0, 255]),
};
export const art = (name: string) => ({ kind: "image", key: name, url: `/art/${name}` }) as const;

/** A map of `tiles`, with the sheet or another picture. */
export const mapOf = (
  tiles: readonly number[],
  mapWidthTiles: number,
  mapHeightTiles: number,
  name = "sheet.png",
): TilesLook => ({ grid: { tiles, mapWidthTiles, mapHeightTiles }, image: art(name) });

/** A map that looks like no other: no two tiles side by side are the same. `holes`: some are 0. */
export function gridOf(columns: number, rows: number, holes = false) {
  const tiles = Array.from({ length: columns * rows }, (_, i) => {
    const mixed = (Math.imul(i + 1, 2654435761) >>> 16) + Math.floor(i / columns);
    return holes && mixed % 3 === 0 ? 0 : (((i % 2) * 8 + (mixed % 8)) % 16) + 1;
  });
  return { tiles, mapWidthTiles: columns, mapHeightTiles: rows } satisfies TileGrid;
}

/** Wait until what the game was told is whole on the screen. */
export const settled = (page: Page): Promise<unknown> =>
  page.evaluate(() => window.backdropLab?.settle?.());

/** Call one function of the lab on the page, then let the game draw. */
export async function call<K extends keyof BackdropLab>(
  page: Page,
  name: K,
  ...args: Parameters<BackdropLab[K]>
): Promise<Awaited<ReturnType<BackdropLab[K]>>> {
  const result = await page.evaluate(
    async ([key, values]) => {
      const run: unknown = window.backdropLab?.[key];
      if (typeof run !== "function") throw new Error(`no ${key}`);
      return run(...values);
    },
    [name, args] as const,
  );
  await settled(page);
  return result;
}

/** Open the game at `url`, with the sheet loaded. WebGL keeps its picture, for `compare`. */
export async function open(page: Page, url = PROD): Promise<void> {
  await page.addInitScript(() => {
    const { getContext } = HTMLCanvasElement.prototype;
    Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
      value(this: HTMLCanvasElement, kind: string, options?: object) {
        return Reflect.apply(getContext, this, [kind, { ...options, preserveDrawingBuffer: true }]);
      },
    });
  });
  await page.route("**/art/*", (route) => {
    const body = FILES[route.request().url().split("/").at(-1) ?? ""];
    return body === undefined
      ? route.fulfill({ status: 404 })
      : route.fulfill({ contentType: "image/png", body });
  });
  await page.goto(url);
  await page.waitForFunction(() => window.backdropLab?.add !== undefined);
  await call(page, "preload", "/art/sheet.png");
}

/** Where a map is seen from. The camera is the one the game was given. */
export interface Sight {
  readonly x?: number;
  readonly y?: number;
  readonly zoom?: number;
  readonly turn?: number;
  readonly density?: number;
  /** The part of the canvas, in its pixels. All of it by default. */
  readonly from?: number;
  readonly to?: number;
}

/** How a picture stands on its actor, at `at`. */
export interface Stand {
  readonly turn?: number;
  readonly scale?: number;
  /** The corner on `at`, from (0, 0) for the top left to (1, 1). */
  readonly anchor?: readonly [x: number, y: number];
  readonly flipX?: boolean;
  readonly flipY?: boolean;
  /** How near of a line a pixel can be of either side, in pixels: a turned corner is rounded twice. */
  readonly slack?: number;
}

/**
 * The pixels of the canvas that are not those of the data: the background, another tile, and with
 * `pixelated` another pixel of the tile. WebGL puts a corner to a 16th of a pixel: a pixel whose centre
 * is that near of a line can be of either side.
 * A picture of scenery is the map that holds its tiles in order, over and over with `repeat`.
 * `drawn` counts the pixels that the map covers.
 * Call it after `call`, which waits until the game drew the change. It reads up to two million pixels, so its loop makes no object.
 */
export async function compare(
  page: Page,
  {
    grid,
    repeat,
    at = [0, 0],
    parallax = [1, 1],
    pixelated = false,
  }: TilesLook & Omit<SceneryLook, "image">,
  { x = 0, y = 0, zoom = 1, turn = 0, density = 1, from = 0, to }: Sight,
  stand: Stand = {},
): Promise<{ drawn: number; wrong: string[] }> {
  const { tiles, mapWidthTiles: columns, mapHeightTiles: rows, tileSizePx: size = 16 } = grid;
  const given = { tiles: Array.from(tiles), columns, rows, size, repeat, at, parallax, pixelated };
  return page.locator("canvas").evaluate(
    (canvas: HTMLCanvasElement, [map, sight, { scale: grown = 1, ...stand }]) => {
      const { width: full, height } = canvas;
      const context = new OffscreenCanvas(full, height).getContext("2d");
      if (context === null) throw new Error("no 2D context");
      context.drawImage(canvas, 0, 0);
      const { data } = context.getImageData(0, 0, full, height);
      const width = (sight.to ?? full) - sight.from;
      const scale = sight.zoom * sight.density;
      const [cos, sin] = [Math.cos(sight.turn) / scale, Math.sin(sight.turn) / scale];
      const [c, s] = [Math.cos(stand.turn ?? 0) / grown, Math.sin(stand.turn ?? 0) / grown];
      const [w, h] = [map.columns * map.size, map.rows * map.size];
      const [left, top] = [w * (stand.anchor?.[0] ?? 0), h * (stand.anchor?.[1] ?? 0)];
      const overX = map.repeat === "x" || map.repeat === "both";
      const overY = map.repeat === "y" || map.repeat === "both";
      const over = (place: number, count: number): number => ((place % count) + count) % count;
      /** What the data says at a place of the map, as 0xrrggbb: the tile, and the pixel in the tile. */
      const told = (right: number, down: number): number => {
        let u = right * c + down * s + left;
        let v = down * c - right * s + top;
        if (stand.flipX) u = w - u;
        if (stand.flipY) v = h - v;
        let column = Math.floor(u / map.size);
        let row = Math.floor(v / map.size);
        if (overX) column = over(column, map.columns);
        if (overY) row = over(row, map.rows);
        const inside = column >= 0 && row >= 0 && column < map.columns && row < map.rows;
        const tile = inside ? (map.tiles[row * map.columns + column] ?? 0) : 0;
        if (tile === 0) return 255;
        const across = over(Math.floor(u), map.size);
        const along = over(Math.floor(v), map.size);
        return ((tile * 15) << 16) | ((across * 16) << 8) | (along * 16);
      };
      const step = (stand.slack ?? 1 / 16) / scale;
      const wrong: string[] = [];
      /** What each column and each row of the screen shows of the tiles: one line of texels. -1: nothing yet. */
      const [columns, rows] = [new Int16Array(width).fill(-1), new Int16Array(height).fill(-1)];
      const straight = map.pixelated && sight.turn === 0 && !stand.turn;
      let drawn = 0;
      for (let j = 0; j < height; j += 1) {
        for (let i = 0; i < width; i += 1) {
          const dx = i + 0.5 - width / 2;
          const dy = j + 0.5 - height / 2;
          const u = sight.x * map.parallax[0] + dx * cos - dy * sin - map.at[0];
          const v = sight.y * map.parallax[1] + dx * sin + dy * cos - map.at[1];
          const first = (j * full + sight.from + i) * 4;
          const r = data[first] ?? 0;
          const g = data[first + 1] ?? 0;
          const b = data[first + 2] ?? 0;
          if (r > 0) drawn += 1;
          if (r > 0 && straight) {
            const column = columns[i] ?? -1;
            const row = rows[j] ?? -1;
            if (column >= 0 && column !== g) wrong.push(`column ${i} shows two lines of texels`);
            if (row >= 0 && row !== b) wrong.push(`row ${j} shows two lines of texels`);
            columns[i] = g;
            rows[j] = b;
          }
          const seen = (r << 16) | (g << 8) | b;
          let right = false;
          for (let side = 0; side < 4 && !right; side += 1) {
            const near = told(u + (side & 1 ? step : -step), v + (side & 2 ? step : -step));
            right = near === seen || (r > 0 && !map.pixelated && near >> 16 === r);
          }
          if (!right) {
            const says = told(u, v);
            wrong.push(
              `${i},${j}: ${r} ${g} ${b}, not ${says >> 16} ${(says >> 8) & 255} ${says & 255}`,
            );
          }
        }
      }
      return { drawn, wrong: wrong.length > 5 ? [...wrong.slice(0, 5), `${wrong.length}`] : wrong };
    },
    [given, { x, y, zoom, turn, density, from, to }, stand] as const,
  );
}
