/** `useTiles` of `@gwenjs/renderer-three/backdrop` (#71), read on the pixels. */
import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import type { TilesLook } from "@gwenjs/renderer-three/backdrop";
import { art, call, compare, DEV, gridOf, mapOf, open, PROD, settled } from "../support/level.js";
import type { Sight } from "../support/level.js";
import { test } from "../support/display.js";
import { colours, extent, frames } from "../support/screen.js";

const SHEET = art("sheet.png");
const BACK = "#0000ff";
const CODE = "RENDERER:TILES_INVALID";

let problems: string[] = [];
test.beforeEach(({ page }) => {
  problems = [];
  page.on("pageerror", (error) => problems.push(error.message));
  page.on("console", (line) => {
    // The browser also says that reading the pixels is slow.
    if (/THREE|WebGL/.test(line.text()) && !line.text().includes("Performance"))
      problems.push(line.text());
  });
});
test.afterEach(() => expect(problems).toEqual([]));

/** Point the camera, then compare. */
async function see(page: Page, look: TilesLook, sight: Sight): Promise<string[]> {
  await call(page, "look", sight.x ?? 0, sight.y ?? 0, sight.zoom, sight.turn);
  const { drawn, wrong } = await compare(page, look, sight);
  const name = `zoom ${sight.zoom ?? 1}, camera ${sight.x ?? 0}, turn ${sight.turn ?? 0}`;
  return drawn > 1000 ? wrong.map((pixel) => `${name}: ${pixel}`) : [`${name}: ${drawn} drawn`];
}

/** The map of most tests: 200 by 50 tiles, around the camera. */
const MAP = { grid: gridOf(200, 50), image: SHEET, at: [-1600, -400] } as const;

for (const density of [1, 1.5]) {
  test.describe(`at density ${density}`, () => {
    test.use({ viewport: { width: 640, height: 400 }, deviceScaleFactor: density });

    // One test for each zoom: all of them in one take 30 seconds in WebKit on the CI runner.
    for (const pixelated of [true, false])
      for (const zoom of [0.75, 1, 1.5, 2.3, 3.7])
        test(`a map of 200 by 50 shows no gap and nothing of a neighbour tile, ${pixelated ? "hard" : "smooth"}, at zoom ${zoom}, at any place and turn of the camera`, async ({
          page,
        }) => {
          await open(page);
          const look = { ...MAP, pixelated };
          await call(page, "add", { tiles: [look] });
          const wrong: string[] = [];
          for (const [x, turn] of [
            [0, 0],
            [0.1, 0],
            [0.37, 0],
            [0.5, 0],
            [101.3, 0.4],
            [-37.7, 1.2],
          ] as const)
            wrong.push(...(await see(page, look, { x, y: x / 3, zoom, turn, density })));
          expect(wrong).toEqual([]);
        });
  });
}

for (const [width, height] of [
  [640, 400],
  [1280, 720],
  [1366, 768],
  [1920, 1080],
] as const) {
  test(`no column and no row of a pixelated map is cut in a window of ${width} x ${height} at the zooms 1.5, 2.3 and 2.5`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await open(page);
    const look = { ...MAP, pixelated: true };
    await call(page, "add", { tiles: [look] });
    for (const zoom of [1.5, 2.3, 2.5]) expect(await see(page, look, { zoom })).toEqual([]);
  });
}

for (const [columns, rows, size, name] of [
  [40, 30, 16, "sheet.png"],
  [1, 200, 16, "sheet.png"],
  [200, 1, 16, "sheet.png"],
  [90, 70, 6, "small.png"],
] as const)
  test(`a tile of a map of ${columns} by ${rows} tiles of ${size} pixels is the one of the data, and 0 is no tile`, async ({
    page,
  }) => {
    await open(page);
    await call(page, "preload", art(name).url);
    const grid = { ...gridOf(columns, rows, true), tileSizePx: size };
    const at = [(-columns * size) / 2, (-rows * size) / 2] as const;
    const look = { grid, image: art(name), at, pixelated: true };
    await call(page, "add", { tiles: [look] });
    for (const zoom of [0.75, 1, 1.5, 2]) expect(await see(page, look, { zoom })).toEqual([]);
  });

test("one draw call for a map, for two sizes of it, in the middle, at a corner and outside", async ({
  page,
}) => {
  await open(page);
  const last = async () => (await call(page, "info"))[0];
  expect(await last()).toBe(0);
  for (const [columns, rows] of [
    [10, 10],
    [200, 50],
  ] as const) {
    const look = { grid: gridOf(columns, rows), image: SHEET, at: [0, 0] } as const;
    const id = await call(page, "add", { tiles: [look] });
    for (const x of [columns * 8, 0, -5000]) {
      await call(page, "look", x, 0);
      expect(await last(), `${columns} by ${rows}, camera at ${x}`).toBe(1);
    }
    await call(page, "remove", Number(id));
  }
});

test("a map fills the view of a flat camera that leans, as the one of an isometric game", async ({
  page,
}) => {
  await open(page);
  await call(page, "add", { tiles: [MAP] });
  await call(page, "look", 0, 0, 1, 0, "main", 0.4);
  const { width = 0, height = 0 } = page.viewportSize() ?? {};
  expect(await extent(page, BACK)).toEqual([-width / 2, -height / 2, width, height]);
});

test("a layer at 0.5 moves by 50 pixels for 100 at zoom 1, by 100 for 200 at zoom 2, and a layer at 0 does not move", async ({
  page,
}) => {
  await open(page);
  for (const [speed, moved] of [
    [1, [100, 200]],
    [0.5, [50, 100]],
    [0, [0, 0]],
  ] as const) {
    const look = { ...mapOf([1], 1, 1), parallax: [speed, speed] } as const;
    const id = Number(await call(page, "add", { tiles: [look] }));
    for (const [i, zoom] of [1, 2].entries()) {
      await call(page, "look", 0, 0, zoom);
      expect(await extent(page, BACK)).toEqual([0, 0, 16 * zoom, 16 * zoom]);
      await call(page, "look", 100, -60, zoom);
      const by = moved[i] ?? Number.NaN;
      expect(await extent(page, BACK), `${speed} at zoom ${zoom}`).toEqual([
        0 - by,
        by * 0.6,
        16 * zoom,
        16 * zoom,
      ]);
    }
    await call(page, "remove", id);
  }
});

/** The size of each texture with two whole numbers in a texel, as the game makes them. */
const watchMaps = (page: Page): Promise<unknown> =>
  page.addInitScript(() => {
    const proto = WebGL2RenderingContext.prototype;
    const { texStorage2D } = proto;
    const seen: string[] = [];
    Object.assign(window, { maps: seen });
    proto.texStorage2D = function (target, levels, format, w, h) {
      if (format === proto.RG16UI) seen.push(`${w}x${h}`);
      texStorage2D.call(this, target, levels, format, w, h);
    };
  });
const mapsOf = (page: Page): Promise<unknown> => page.evaluate(() => Reflect.get(window, "maps"));

/** The largest side of a texture, as the game reads it. */
const limit = (page: Page, most: number): Promise<unknown> =>
  page.addInitScript((value) => {
    const proto = WebGL2RenderingContext.prototype;
    const { getParameter } = proto;
    proto.getParameter = function limited(name) {
      return name === proto.MAX_TEXTURE_SIZE ? value : getParameter.call(this, name);
    };
  }, most);

for (const [says, columns, rows, texture] of [
  ["as many columns as the largest side", 64, 40, "64x40"],
  ["one column more than the largest side", 65, 40, "51x51"],
  ["one row more than the largest side", 40, 65, "51x51"],
] as const)
  test(`a map with ${says} has the right tiles at its four corners and on each side of a change of row`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 200 });
    await limit(page, 64);
    await watchMaps(page);
    await open(page);
    for (const pixelated of [true, false]) {
      const look = { grid: gridOf(columns, rows, true), image: SHEET, pixelated } as const;
      const id = await call(page, "add", { tiles: [look] });
      for (const x of [0, columns * 8, columns * 16])
        for (const y of [0, rows * 8, rows * 16])
          expect(await see(page, look, { x, y, zoom: 1.5 })).toEqual([]);
      await call(page, "remove", Number(id));
    }
    expect(await mapsOf(page)).toEqual([texture, texture]);
  });

test("a map with one column more than the largest side has the right tiles at both ends when the game compiled its program before", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 200 });
  await limit(page, 64);
  // Of each program of a map, in order: is it the one with `LONG`?
  await page.addInitScript(() => {
    const proto = WebGL2RenderingContext.prototype;
    const { shaderSource } = proto;
    const seen: boolean[] = [];
    Object.assign(window, { programs: seen });
    proto.shaderSource = function (shader, source) {
      if (source.includes("#ifdef LONG")) seen.push(source.includes("#define LONG"));
      shaderSource.call(this, shader, source);
    };
  });
  await open(page);
  await call(page, "redraw", "compile");
  const look = { grid: gridOf(65, 40), image: SHEET } as const;
  await call(page, "add", { tiles: [look] });
  for (const x of [0, 65 * 16]) expect(await see(page, look, { x, y: 320 })).toEqual([]);
  expect(await page.evaluate(() => Reflect.get(window, "programs"))).toEqual([false, true]);
});

test("a map whose sheet three.js shrinks shows nothing of a neighbour tile", async ({ page }) => {
  await limit(page, 16);
  await open(page);
  const look = { grid: gridOf(16, 16), image: SHEET, at: [-128, -128] } as const;
  await call(page, "add", { tiles: [look] });
  for (const zoom of [1, 2, 3.7]) expect(await see(page, look, { zoom, turn: 0.2 })).toEqual([]);
  expect(problems.splice(0)).toEqual([expect.stringContaining("Texture has been resized")]);
});

for (const zoom of [1, 1.5, 2.3, 2.5])
  test(`a map wider than the largest side of a texture has the right tile at both ends and on each side of a change of row, at zoom ${zoom}`, async ({
    page,
  }) => {
    // An odd side puts the centres of the pixels on the lines between the texels.
    await page.setViewportSize({ width: 641, height: 121 });
    await open(page);
    const most = await page.evaluate(() => {
      const gl = new OffscreenCanvas(1, 1).getContext("webgl2");
      return gl?.getParameter(gl.MAX_TEXTURE_SIZE);
    });
    const columns = Number(most) + 100;
    expect(columns).toBeGreaterThan(2048);
    const look = { grid: gridOf(columns, 3), image: SHEET, pixelated: true } as const;
    await call(page, "add", { tiles: [look] });
    // The texture is a square: its rows change every `side` tiles, so the view holds one at 50 tiles or less.
    const side = Math.ceil(Math.sqrt(columns * 3));
    for (const column of [0, side, side * 2, Math.floor(columns / 2), columns])
      expect(await see(page, look, { x: column * 16, y: 24, zoom })).toEqual([]);
  });

for (const [mode, url] of [
  ["production", PROD],
  ["development", DEV],
] as const) {
  test(`in ${mode}, a map above the square of the largest side says it once and is not drawn, and one at the limit is`, async ({
    page,
  }) => {
    // A map of 257 tiles is above it.
    await limit(page, 16);
    await open(page, url);
    await call(page, "add", { tiles: [{ grid: gridOf(257, 1), image: SHEET, at: [-2056, 0] }] });
    await frames(page, 10);
    expect(await extent(page, BACK)).toEqual([]);
    const says = "The map of 257 x 1 has more than the 256 tiles that this graphics card can hold.";
    expect(await call(page, "errors")).toEqual([expect.stringContaining(`${CODE} [GWEN] ${says}`)]);
    const look = { grid: gridOf(256, 1), image: SHEET, at: [-64, 0] } as const;
    await call(page, "add", { tiles: [look] });
    // Its sheet has one texel for 4 pixels now: nothing of a neighbour is mixed even so.
    expect(await see(page, look, { zoom: 2 })).toEqual([]);
    expect(await call(page, "errors")).toHaveLength(1);
    // three.js shrinks the sheet too, and says it.
    expect(problems.splice(0)).toEqual([expect.stringContaining("Texture has been resized")]);
  });
}

/** The five faults: what the game gives, what development says, and the tiles production draws. */
const FAULTS = [
  ["a side", mapOf([1, 1], 2.5, 1), "mapWidthTiles is 2.5.", []],
  [
    "the length",
    mapOf([1, 2, 3], 2, 2),
    "tiles.length is 3, but a map of 2 x 2 has 4 tiles.",
    [1, 2, 3, 0],
  ],
  [
    "a number",
    mapOf([1, -1, 1.5, 4], 2, 2),
    "column 1, row 0: -1 is not a tile number.",
    [1, 0, 0, 4],
  ],
  [
    "above the picture",
    mapOf([16, 17, 17, 1], 2, 2),
    'column 1, row 0: the tile 17 is above the 16 tiles of "/art/sheet.png".',
    [16, 0, 0, 1],
  ],
  [
    "the picture",
    mapOf([1, 2], 2, 1, "odd.png"),
    '"/art/odd.png" is 40 x 20 pixels: a side is not a multiple of tileSizePx (16).',
    [1, 1],
  ],
] as const;

for (const [name, look, says, drawn] of FAULTS) {
  /** The corner of each of the four first tiles: is a tile there? */
  const shown = async (page: Page): Promise<boolean[]> => {
    const at = drawn.map((_, i) => [(i % 2) * 16 + 8, (i >> 1) * 16 + 8] as const);
    return (await colours(page, at)).map((colour) => colour !== BACK);
  };

  test(`in development, a map with a fault in ${name} says it once, with its place`, async ({
    page,
  }) => {
    await open(page, DEV);
    const threw = await call(page, "add", { tiles: [look] });
    await frames(page, 30);
    await call(page, "split");
    const errors = await call(page, "errors");
    expect(typeof threw === "string" ? [threw, ...errors] : errors).toEqual([
      expect.stringContaining(`${CODE} `),
    ]);
    expect([threw, ...errors].join()).toContain(says);
  });

  test(`in production, a map with a fault in ${name} draws its right tiles and says nothing`, async ({
    page,
  }) => {
    await open(page);
    await call(page, "add", { tiles: [look] });
    await page.waitForLoadState("networkidle");
    await settled(page);
    expect(await shown(page)).toEqual(drawn.map((tile) => tile > 0));
    if (drawn.length === 0) expect(await extent(page, BACK)).toEqual([]);
    expect(await call(page, "errors")).toEqual([]);
  });
}
