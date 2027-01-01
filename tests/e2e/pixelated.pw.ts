/**
 * A large picture of `useImage` with hard pixels is cut to the view (#75). On a graphics card, the part
 * out of the view made some pixels show the next texel. The software card of the CI does not: these
 * tests read what the card is given to draw, and that the cut moves no pixel of the picture.
 */
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import type { ImageLook } from "@gwenjs/renderer-three/visual";
import { art, call, compare, open } from "../support/level.js";
import type { Sight, Stand } from "../support/level.js";
import { frames } from "../support/screen.js";

declare global {
  interface Window {
    /** The corners of the looks of each draw call of the last picture, in world units. */
    drawn: number[][];
    /** How many numbers the last picture sent to the card, each time. */
    sizes: number[];
  }
}

test.use({ viewport: { width: 400, height: 200 } });

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    window.drawn = [];
    window.sizes = [];
    let [calls, counts]: [number[][], number[]] = [[], []];
    const proto = WebGL2RenderingContext.prototype;
    const { bufferSubData, drawElements } = proto;
    Object.defineProperty(proto, "bufferSubData", {
      value(this: WebGL2RenderingContext, ...given: unknown[]) {
        counts.push(Number(given[4]));
        Reflect.apply(bufferSubData, this, given);
      },
    });
    proto.drawElements = function (...given) {
      const program: WebGLProgram = this.getParameter(this.CURRENT_PROGRAM);
      const place = this.getAttribLocation(program, "position");
      if (this.getAttribLocation(program, "spot") >= 0) {
        const buffer = this.getVertexAttrib(place, this.VERTEX_ATTRIB_ARRAY_BUFFER_BINDING);
        this.bindBuffer(this.COPY_READ_BUFFER, buffer);
        // Six indices of four bytes, and four corners of two numbers, for each look.
        const corners = new Float32Array((given[1] / 6) * 8);
        this.getBufferSubData(this.COPY_READ_BUFFER, (given[3] / 24) * 32, corners);
        calls.push([...corners]);
      }
      drawElements.apply(this, given);
    };
    let last = 0;
    const ask = window.requestAnimationFrame.bind(window);
    const { port1, port2 } = new MessageChannel();
    // The game draws in a promise, after its animation frame returns.
    port1.onmessage = () => {
      [window.drawn, window.sizes] = [calls, counts];
      [calls, counts] = [[], []];
    };
    window.requestAnimationFrame = (run) =>
      ask((time) => {
        // Once for each picture, whatever the number of callbacks.
        if (time !== last) port2.postMessage(0);
        last = time;
        run(time);
      });
  });
  await open(page);
});

/** The whole sheet: 4 by 4 tiles of 16 texels, 64 by 64. */
const SHEET = { image: art("sheet.png"), pixelated: true } as const;

/** The map that has the pixels of the sheet, drawn `across` by `down` times. */
function copiesOf(across: number, down = across) {
  const [mapWidthTiles, mapHeightTiles] = [across * 4, down * 4];
  const tiles = Array.from({ length: mapWidthTiles * mapHeightTiles }, (_, i) => {
    return (Math.floor(i / mapWidthTiles) % 4) * 4 + ((i % mapWidthTiles) % 4) + 1;
  });
  return { tiles, mapWidthTiles, mapHeightTiles };
}

/** The eight numbers of the corners of each look that the card drew. */
const corners = async (page: Page): Promise<number[][]> => {
  await frames(page);
  const all = (await page.evaluate(() => window.drawn)).flat();
  return Array.from({ length: all.length / 8 }, (_, i) => all.slice(i * 8, i * 8 + 8));
};
/** The width and the height of the box around a look, in world units. */
const extent = (look: readonly number[]): number[] =>
  [0, 1].map((axis) => {
    const side = look.filter((_, i) => i % 2 === axis);
    return Math.max(...side) - Math.min(...side);
  });
const sizes = async (page: Page): Promise<number[][]> => (await corners(page)).map(extent);

/** When the camera turns, no side of a picture is in the view: the software card is not exact there. */
const SIGHTS: readonly Sight[] = [
  {},
  { x: 31.5, y: 17, zoom: 1.5 },
  { x: -40, y: 22.25, zoom: 3 },
  { x: 9, y: -13, zoom: 7 },
  { x: 6.3, y: -3.7, zoom: 9, turn: 0.45 },
  { x: 2.3, y: 1.7, zoom: 11, turn: -2.1 },
];

const CASES: readonly (readonly [string, Partial<ImageLook>, Stand, number])[] = [
  ["of 64 by 64", {}, {}, 1],
  ["of 64 by 64 on an actor scaled by 12", {}, { scale: 12 }, 1],
  ["of 768 by 768 in copies", { w: 768, h: 768, repeat: [64, 64] }, {}, 12],
  ["turned", { w: 768, h: 768, repeat: [64, 64] }, { turn: 0.4, scale: 1.25 }, 12],
  ["with flipX", { w: 768, h: 768, repeat: [64, 64] }, { flipX: true }, 12],
  ["with flipY, turned", { w: 768, h: 768, repeat: [64, 64] }, { flipY: true, turn: 3 }, 12],
  ["with its anchor on a side", { w: 768, h: 768, repeat: [64, 64] }, { anchor: [0.25, 1] }, 12],
];

for (const [name, look, stand, copies] of CASES) {
  test(`a picture with hard pixels ${name}: the card draws no more than the view, each pixel at its place`, async ({
    page,
  }) => {
    const { turn = 0, scale = 1, anchor = [0.5, 0.5], ...flips } = stand;
    const image: ImageLook = { ...SHEET, ...look, ...flips, anchor };
    await call(page, "add", { image, at: [5, -3], turn, scale });
    for (const sight of SIGHTS) {
      const { x = 0, y = 0, zoom = 1 } = sight;
      await call(page, "look", x, y, zoom, sight.turn);
      const map = { ...SHEET, grid: copiesOf(copies), at: [5, -3] } as const;
      const seen = await compare(page, map, sight, {
        ...stand,
        anchor,
        slack: sight.turn || turn ? 0.25 : 1 / 16,
      });
      expect(seen.wrong, JSON.stringify(sight)).toEqual([]);
      expect(seen.drawn, JSON.stringify(sight)).toBeGreaterThan(1000);
      // The diagonal of the view, and one turned box around another: twice its length is enough.
      const most = (2 * Math.hypot(400, 200) * 1.02) / zoom;
      const [size = [Number.NaN]] = await sizes(page);
      expect(Math.max(...size), JSON.stringify(sight)).toBeLessThanOrEqual(most);
    }
  });
}

test("a part of a sheet that is cut shows nothing of the rest of the sheet", async ({ page }) => {
  // The second tile of the second row: the tile 6.
  const image = { ...SHEET, frame: [16, 16, 16, 16], w: 512, h: 512, repeat: [16, 16] } as const;
  await call(page, "add", { image });
  const grid = {
    tiles: Array.from({ length: 1024 }, () => 6),
    mapWidthTiles: 32,
    mapHeightTiles: 32,
  };
  for (const [x, y, zoom] of [
    [0, 0, 1],
    [250, 250, 1.5],
    [-101.5, 33, 7],
  ] as const) {
    await call(page, "look", x, y, zoom);
    const seen = await compare(page, { ...SHEET, grid, at: [-256, -256] }, { x, y, zoom });
    expect(seen.wrong, `${x}, ${y} at ${zoom}`).toEqual([]);
    expect(Math.max(...((await sizes(page))[0] ?? []))).toBeLessThan((400 * 1.02) / zoom);
  }
});

test("two views of two zooms: the picture is cut in one and whole in the other, and right in both", async ({
  page,
}) => {
  const map = { ...SHEET, grid: copiesOf(1), at: [-32, -32] } as const;
  await call(page, "add", { image: SHEET });
  await call(page, "split");
  for (const [main, right] of [
    [7, 1],
    [1, 7],
    [7, 5],
  ] as const) {
    await call(page, "look", 3, 2, main, 0, "main");
    await call(page, "look", -4, 1, right, 0, "right");
    const left = await compare(page, map, { x: 3, y: 2, zoom: main, to: 200 });
    expect(left.wrong, `main at ${main}`).toEqual([]);
    const other = await compare(page, map, { x: -4, y: 1, zoom: right, from: 200 });
    expect(other.wrong, `right at ${right}`).toEqual([]);
    const wide = (await sizes(page)).map(([w = 0]) => w);
    expect(wide).toHaveLength(2);
    for (const [view, zoom] of [main, right].entries())
      if (zoom === 1) expect(wide[view], `${zoom}`).toBe(64);
      else expect(wide[view], `${zoom}`).toBeCloseTo((200 * 1.01) / zoom, 3);
  }
});

test("a picture that is small on the screen, a smooth one and a box are not cut, and send only their place", async ({
  page,
}) => {
  // One eighth of the shorter side of the view is 25 units.
  const small = { ...SHEET, w: 16, h: 16 };
  await call(page, "add", { image: small, at: [200, 100] });
  expect(await sizes(page)).toEqual([[16, 16]]);
  expect(await page.evaluate(() => window.sizes)).toHaveLength(1);
  await call(page, "add", { image: { image: art("sheet.png"), w: 768, h: 768 } });
  await call(page, "add", { box: { w: 900, h: 900, color: "#fff" } });
  expect(await sizes(page)).toContainEqual([768, 768]);
  expect(await sizes(page)).toContainEqual([900, 900]);
  expect(await page.evaluate(() => window.sizes)).toHaveLength(1);
});

test("a picture is large by its size on the screen, against the shorter side of the view", async ({
  page,
}) => {
  await call(page, "add", { image: { ...SHEET, w: 16, h: 16 } });
  await call(page, "look", 0, 0, 30);
  expect((await sizes(page))[0]?.[0]).toBeCloseTo((400 * 1.01) / 30, 3);
  await call(page, "remove", 0);
  // Its middle is on a corner of the view. Its diagonal is over 25 units, and under 50.
  await call(page, "add", { image: { ...SHEET, w: 30, h: 30 }, at: [200, 100] });
  await call(page, "look", 0, 0, 1);
  expect((await sizes(page))[0]?.[0]).toBeCloseTo(15 + 2, 3);
});

test("a picture that is cut no more has its four corners again, and sends only its place", async ({
  page,
}) => {
  const map = { ...SHEET, grid: copiesOf(1), at: [-32, -32] } as const;
  await call(page, "add", { image: SHEET });
  await call(page, "look", 10, 10, 7);
  expect((await sizes(page))[0]?.[0]).toBeLessThan(64);
  expect(await page.evaluate(() => window.sizes)).toHaveLength(2);
  await call(page, "look", 0, 0, 1);
  expect((await compare(page, map, {})).wrong).toEqual([]);
  expect(await sizes(page)).toEqual([[64, 64]]);
  expect(await page.evaluate(() => window.sizes)).toHaveLength(1);
});

// In the middle of a view, the view that goes on has whole pictures: nothing is out of place, but a graphics
// card can show the next texel there, as before #75. So these rows read the tiles, and not the texels.
for (const how of ["scene", "mesh", "copy", "same", "once"] as const) {
  test(`a game that draws the scene itself (${how}): each view has the right pixels`, async ({
    page,
  }) => {
    const pixelated = how === "scene" || how === "once";
    const map = { ...SHEET, grid: copiesOf(12), at: [-384, -384], pixelated } as const;
    const image = { ...SHEET, w: 768, h: 768, repeat: [64, 64] } as const;
    // Before the other one in the buffers, and never cut.
    await call(page, "add", { image, at: [5000, 0] });
    await call(page, "add", { image });
    await call(page, "split");
    await call(page, "look", 3, 2, 1, 0, "main");
    await call(page, "look", -90, 41, 1.5, 0, "right");
    await call(page, "redraw", how);
    const left = await compare(page, map, { x: 3, y: 2, to: 200 });
    expect(left).toEqual({ drawn: 200 * 200, wrong: [] });
    const right = await compare(page, map, { x: -90, y: 41, zoom: 1.5, from: 200 });
    expect(right).toEqual({ drawn: 200 * 200, wrong: [] });
  });
}

for (const [when, before] of [
  ["after gwen", false],
  ["before gwen", true],
] as const) {
  test(`a game that draws the scene on a second canvas ${when}: the two canvases stay the same`, async ({
    page,
  }) => {
    const small = { ...SHEET, w: 16, h: 16 };
    await call(page, "add", { image: { ...SHEET, w: 768, h: 768 }, at: [0, 450] });
    const half = Number(await call(page, "add", { image: SHEET, at: [200, -40] }));
    const old = Number(await call(page, "add", { image: small, at: [-100, 0] }));
    await call(page, "twin", before);
    const same = async (what: string): Promise<void> => {
      await frames(page, 6);
      expect(await call(page, "apart"), what).toBe(0);
    };
    await same("a picture is cut, another one in part");
    await call(page, "move", half, 0, -40);
    await same("the second one comes into the view");
    await call(page, "remove", old);
    await call(page, "add", { image: { ...small, flipX: true }, at: [-100, 0] });
    await same("a small one is another one");
    await call(page, "redraw", "once");
    await call(page, "move", half, 50, -40);
    await same("the game updates the scene once");
  });
}

test("each large picture of an order is cut, and a small one beside them sends only its place", async ({
  page,
}) => {
  const large = { ...SHEET, w: 768, h: 768 };
  await call(page, "add", { box: { w: 900, h: 900, color: "#fff" } });
  await call(page, "add", { image: large });
  await call(page, "add", { image: { ...SHEET, w: 16, h: 16 } });
  await call(page, "add", { image: large, at: [100, 0] });
  await call(page, "add", { image: large, at: [-100, 0] });
  const seen = await corners(page);
  const widths = seen.map((each) => extent(each)[0]);
  expect(widths[0]).toBe(900);
  expect(widths[1]).toBeCloseTo(404, 3);
  expect(widths[2]).toBe(16);
  expect(widths[3]).toBeCloseTo(404, 3);
  expect(widths[4]).toBeCloseTo(404, 3);
  // What the shader reads, three numbers a corner: for the first picture, then for the two last ones.
  expect(await page.evaluate(() => window.sizes)).toEqual([5 * 8, 12, 24]);
});

test("a large picture that is cut follows its actor", async ({ page }) => {
  const image = { ...SHEET, w: 768, h: 768, repeat: [64, 64] } as const;
  const id = Number(await call(page, "add", { image }));
  for (const [x, y] of [
    [17, -9],
    [-120, 60],
  ] as const) {
    await call(page, "move", id, x, y);
    // gwen draws an actor between its two last steps.
    await frames(page, 6);
    const map = { ...SHEET, grid: copiesOf(12), at: [x - 384, y - 384] } as const;
    expect(await compare(page, map, {})).toEqual({ drawn: 400 * 200, wrong: [] });
  }
});

test("a large picture out of the view is not cut, and sends only its place", async ({ page }) => {
  await call(page, "add", { image: { ...SHEET, w: 768, h: 768 }, at: [5000, 0] });
  expect(await sizes(page)).toEqual([[768, 768]]);
  expect(await page.evaluate(() => window.sizes)).toEqual([8]);
});

test("a flat camera that leans sees the picture up to the edges of its view", async ({ page }) => {
  await call(page, "add", { image: { ...SHEET, w: 768, h: 768 } });
  await call(page, "look", 0, 0, 1, 0, "main", 1.2);
  const { drawn } = await compare(page, { ...SHEET, grid: copiesOf(1) }, {});
  expect(drawn).toBe(400 * 200);
  expect((await sizes(page))[0]?.[0]).toBeCloseTo(404, 3);
});

test("a camera with a perspective does not cut the picture", async ({ page }) => {
  await call(page, "add", { image: { ...SHEET, w: 768, h: 768 } });
  await call(page, "far", 100);
  expect(await sizes(page)).toEqual([[768, 768]]);
});
