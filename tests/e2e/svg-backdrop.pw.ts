/** An SVG drawn by `useTiles` or `useScenery` larger than its file, or on a dense screen, is as sharp as the file (#81). */
import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import type { DecorProps } from "../../fixtures/app-2d-backdrop/src/plugins/lab.js";
import { test } from "../support/display.js";
import { art, call, open } from "../support/level.js";
import { frames } from "../support/screen.js";
import { textures, watchTextures } from "../support/textures.js";
import { drawing, reds, wrong } from "../support/vectors.js";

/** 40 by 20: the tile 1 has the shapes, the tile 2 is red. */
const SVG = art("40x20.svg");
/** The file as it is, its centre at (0, 0). */
const AT = [-20, -10] as const;
const SCENERY = { image: SVG, at: AT } as const;
const tiles = (...list: number[]) =>
  ({ tiles: list, mapWidthTiles: list.length, mapHeightTiles: 1, tileSizePx: 20 }) as const;
const MAP = { image: SVG, at: AT, grid: tiles(1, 2) } as const;
const WAYS: readonly (readonly [string, DecorProps])[] = [
  ["scenery", { scenery: [SCENERY] }],
  ["tiles", { tiles: [MAP] }],
];

test.use({ viewport: { width: 480, height: 320 } });

async function start(page: Page): Promise<void> {
  await watchTextures(page);
  await open(page);
  await page.route("**/art/*.svg", (route) =>
    route.fulfill({ contentType: "image/svg+xml", body: drawing(40, 20) }),
  );
  await call(page, "preload", SVG.url);
  await call(page, "preload", "/art/odd.png");
  // The sheet of the other tests, that nothing draws here.
  expect(await widths(page)).toEqual([]);
}
/** The width of each texture, without the lists of tiles: each one has one row. */
const widths = async (page: Page): Promise<number[]> =>
  (await textures(page)).filter(({ h }) => h > 1).map(({ w }) => w);

const draw = async (page: Page, props: DecorProps): Promise<number> => {
  const id = Number(await call(page, "add", props));
  await frames(page, 4);
  return id;
};

for (const density of [1, 2]) {
  test.describe(`density ${density}`, () => {
    test.use({ deviceScaleFactor: density });

    test("a map and a picture of scenery are as sharp as the file at 1, 2, 4 and 8 times its size", async ({
      page,
    }) => {
      await start(page);
      const found: Record<string, number> = {};
      for (const [way, props] of WAYS) {
        const id = await draw(page, props);
        for (const zoom of [1, 2, 4, 8]) {
          await call(page, "look", 0, 0, zoom);
          await frames(page, 4);
          const count = await wrong(page, { scale: zoom * density });
          // WebKit draws 4 pixels of a file at its own size its own way, as it does for a look.
          found[`${way} ${zoom}`] = zoom * density === 1 && count <= 4 ? 0 : count;
        }
        await call(page, "remove", id);
      }
      expect(Object.entries(found).filter(([, count]) => count > 0)).toEqual([]);
    });

    test("the tiles and the copies of a picture show nothing of what is beside them in the file", async ({
      page,
    }) => {
      await start(page);
      await call(page, "look", 0, 0, 4);
      const id = await draw(page, { tiles: [{ ...MAP, at: [-40, -10], grid: tiles(1, 1, 1, 1) }] });
      // At 2.33 and 3.77, the centre of a pixel can be nearer to the edge of a tile than half a texel.
      for (const zoom of [2.33, 3.77, 4]) {
        await call(page, "look", 0, 0, zoom);
        await frames(page, 4);
        expect(await reds(page), `a map of the first tile, zoom ${zoom}`).toBe(0);
      }
      const part = [0, 0, 20, 20] as const;
      expect(await wrong(page, { scale: 4 * density, part, across: 4 })).toBe(0);
      await call(page, "remove", id);
      await draw(page, { scenery: [{ ...SCENERY, at: [-60, -10], repeat: "x" }] });
      expect(await wrong(page, { scale: 4 * density, across: 3 }), "copies").toBe(0);
    });
  });
}

test("the same SVG in a map, in scenery and in a look has one texture, which goes back to the file after them", async ({
  page,
}) => {
  await start(page);
  await call(page, "look", 0, 0, 4);
  const image = { image: SVG } as const;
  const all = await draw(page, { tiles: [MAP], scenery: [SCENERY], image });
  expect(await widths(page)).toEqual([160]);
  await call(page, "remove", all);
  await expect.poll(() => widths(page), "no one draws it").toEqual([]);
  await call(page, "look", 0, 0, 1);
  await draw(page, { scenery: [SCENERY] });
  expect(await widths(page)).toEqual([40]);
});

test("an SVG has its size from its first picture, also when its file comes after the call, and after the programs", async ({
  page,
}) => {
  await start(page);
  await call(page, "redraw", "compile");
  await call(page, "look", 0, 0, 4);
  let open = (): void => {};
  const gate = new Promise<void>((done) => (open = done));
  await page.route("**/art/late*.svg", async (route) => {
    await gate;
    await route.fulfill({ contentType: "image/svg+xml", body: drawing(40, 20) });
  });
  const [image, left] = [art("late.svg"), art("late-left.svg")];
  const gone = await draw(page, { scenery: [{ image: left, at: AT }] });
  // A hole, then the first tile.
  await draw(page, { tiles: [{ ...MAP, image, at: [-40, -10], grid: tiles(0, 1, 0) }] });
  await draw(page, { scenery: [{ image, at: [-20, 20] }] });
  await call(page, "remove", gone);
  expect(await widths(page)).toEqual([]);
  open();
  await expect.poll(() => widths(page)).toEqual([160]);
  await frames(page, 4);
  const made = await page.evaluate(() => window.textures?.made.filter(({ h }) => h > 1));
  expect(
    made?.map(({ w }) => w),
    "no smaller one before",
  ).toEqual([160]);
  const url = image.url;
  const at = [-40, 0] as const;
  expect(await wrong(page, { url, scale: 4, part: [0, 0, 20, 20], at }), "beside a hole").toBe(0);
  expect(await call(page, "errors")).toEqual([]);
});

/** The left view is far from the file and sees it 8 times as large. The right one sees it twice as large. */
async function apart(page: Page): Promise<void> {
  await start(page);
  await call(page, "split");
  await call(page, "look", 500, 0, 8);
  await call(page, "look", 0, 0, 2, 0, "right");
}

for (const [way, props] of WAYS)
  test(`an SVG in ${way} does not grow for a large view that does not show it`, async ({
    page,
  }) => {
    await apart(page);
    const id = await draw(page, props);
    expect(await widths(page), "out of the large view").toEqual([80]);
    await call(page, "remove", id);
    await expect.poll(() => widths(page), "it left").toEqual([]);
  });

test("an SVG grows for the view that shows it larger, by its parallax or without end", async ({
  page,
}) => {
  await apart(page);
  // Half as fast as the camera: at 500, it is 250 to the left. Without end, it is in any view.
  const near = await draw(page, { scenery: [{ ...SCENERY, at: [230, -10], parallax: [0.5, 1] }] });
  expect(await widths(page), "parallax").toEqual([320]);
  await call(page, "remove", near);
  await expect.poll(() => widths(page), "parallax, left").toEqual([]);
  await draw(page, { scenery: [{ ...SCENERY, repeat: "x" }] });
  expect(await widths(page), "without end").toEqual([320]);
});

for (const [way, props] of WAYS)
  test(`with a perspective, an SVG in ${way} grows as the screen asks`, async ({ page }) => {
    await start(page);
    // The view is 1 radian high, for 320 pixels: at this distance, a unit takes 4 of them.
    await call(page, "far", 40 / Math.tan(0.5));
    const id = await draw(page, props);
    expect(await widths(page)).toEqual([160]);
    await call(page, "remove", id);
    await expect.poll(() => widths(page), "it left").toEqual([]);
  });

test("with a perspective, an SVG grows as its near side asks, in a view that leans to the horizon", async ({
  page,
}) => {
  await start(page);
  // At the near corners a unit takes 7.7 pixels along x, and 8.7 along y. In the middle it takes 2.6. The view starts
  // 30 units away.
  await call(page, "far", 30, 1.3);
  const id = await draw(page, { scenery: [SCENERY] });
  expect(await widths(page), "under the camera, out of the view").toEqual([40]);
  await call(page, "remove", id);
  await draw(page, { scenery: [{ ...SCENERY, repeat: "both" }] });
  expect(await widths(page), "without end").toEqual([640]);
});

for (const [how, camera] of [
  ["scene", "a camera of its own"],
  ["copy", "a copy of the camera of a view, ten times nearer"],
  ["same", "the very camera of a view, ten times nearer"],
] as const) {
  for (const [way, props] of WAYS)
    test(`a game that draws the scene with ${camera} gets no error, and the view says the size of an SVG in ${way}`, async ({
      page,
    }) => {
      await start(page);
      await call(page, "redraw", how);
      await call(page, "look", 0, 0, 2);
      const id = await draw(page, props);
      expect(await call(page, "errors")).toEqual([]);
      expect(await widths(page)).toEqual([80]);
      expect(await wrong(page, { scale: 2 })).toBe(0);
      await call(page, "remove", id);
      await expect.poll(() => widths(page), "it left").toEqual([]);
    });
}

for (const [way, props] of [
  ["scenery", { scenery: [{ ...SCENERY, pixelated: true }] }],
  ["tiles", { tiles: [{ ...MAP, pixelated: true }] }],
] as const)
  test(`with pixelated, an SVG in ${way} keeps the pixels of the file, beside one that grows too`, async ({
    page,
  }) => {
    await start(page);
    await call(page, "look", 0, 0, 4);
    const id = await draw(page, props);
    expect(await widths(page)).toEqual([40]);
    const clip = { x: 160, y: 120, width: 160, height: 80 };
    const before = await page.screenshot({ clip });
    const other = await draw(page, { scenery: [{ ...SCENERY, at: [-20, 20] }] });
    expect(await widths(page), "beside").toEqual([160]);
    expect((await page.screenshot({ clip })).equals(before)).toBe(true);
    await call(page, "remove", id);
    await call(page, "remove", other);
    await expect.poll(() => widths(page), "they left").toEqual([]);
  });

test("a PNG in a map or in scenery never grows, and makes no canvas", async ({ page }) => {
  await start(page);
  const canvases = () => page.evaluate(() => window.textures?.canvases);
  const before = await canvases();
  await call(page, "look", 0, 0, 8);
  const image = art("odd.png");
  await draw(page, { scenery: [{ image, at: AT }], tiles: [{ ...MAP, image }] });
  const made = (await textures(page)).filter(({ h }) => h > 1);
  expect(made.map(({ w, levels }) => [w, levels])).toEqual([[40, 1]]);
  expect(await canvases()).toBe(before);
});
