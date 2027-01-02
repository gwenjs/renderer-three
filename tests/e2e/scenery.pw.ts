/** `useScenery` of `#gwen/backdrop` (#71), read on the pixels. */
import { expect } from "@playwright/test";
import type { SceneryLook } from "@gwenjs/renderer-three/backdrop";
import { test } from "../support/display.js";
import { art, call, compare, gridOf, mapOf, open } from "../support/level.js";
import { colours, extent } from "../support/screen.js";

const BACK = "#0000ff";
/** The sheet is the map of its 16 tiles in order: one picture of 64 by 64. */
const ALL = mapOf(
  Array.from({ length: 16 }, (_, i) => i + 1),
  4,
  4,
);

test.use({ viewport: { width: 400, height: 200 } });

test("a picture of scenery has the size of its file, with its corner on at", async ({ page }) => {
  await open(page);
  const look = { image: art("odd.png"), at: [-30, 10] } as const;
  const id = Number(await call(page, "add", { scenery: [look] }));
  expect(await extent(page, BACK)).toEqual([-30, 10, 40, 20]);
  await call(page, "set", id, 0, { at: [5, 6] });
  expect(await extent(page, BACK)).toEqual([5, 6, 40, 20]);
  await call(page, "remove", id);
  expect(await extent(page, BACK)).toEqual([]);
});

for (const repeat of [undefined, "x", "y", "both"] as const) {
  test(`repeat ${repeat}: the copies fill the view without end and without a gap, in two viewports, at any zoom, place and turn`, async ({
    page,
  }) => {
    await open(page);
    await call(page, "split");
    const wrong: string[] = [];
    for (const [name, pixelated] of [
      ["sheet.png", true],
      ["one.png", false],
    ] as const) {
      const style = { at: [-20, -13], parallax: [0.5, 0.25], pixelated } as const;
      const look: SceneryLook = { ...style, image: art(name), ...(repeat && { repeat }) };
      // The second file has one colour: a gap or a mix at the side of a copy changes it.
      const same = { ...(pixelated ? ALL : mapOf([1], 1, 1)), ...look };
      await call(page, "preload", look.image.url);
      const id = Number(await call(page, "add", { scenery: [look] }));
      for (const [x, y, zoom, turn] of [
        [0, 0, 1, 0],
        [13.3, -7.1, 1.5, 0],
        [-50, 20, 0.75, 0.6],
        [31, 9, 2.3, 2.5],
      ] as const) {
        await call(page, "look", x, y, zoom, turn);
        await call(page, "look", -x * 3, y, zoom, -turn, "right");
        const seen = [
          await compare(page, same, { x, y, zoom, turn, to: 200 }),
          await compare(page, same, { x: -x * 3, y, zoom, turn: -turn, from: 200, to: 400 }),
        ];
        for (const view of seen) {
          wrong.push(...view.wrong.map((pixel) => `${name}, zoom ${zoom}, turn ${turn}: ${pixel}`));
          if (repeat === "both") expect(view.drawn).toBe(200 * 200);
        }
      }
      await call(page, "remove", id);
    }
    expect(wrong).toEqual([]);
  });
}

test("no column and no row of a pixelated picture without end is cut, near (0, 0), at 100,000 and at 1,000,000 from it", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await open(page);
  const look = { image: art("sheet.png"), repeat: "both", pixelated: true } as const;
  await call(page, "add", { scenery: [look] });
  for (const x of [0, 100_000, 1_000_000])
    for (const zoom of [1.5, 2.3, 2.5]) {
      await call(page, "look", x, x, zoom);
      const { drawn, wrong } = await compare(page, { ...ALL, ...look }, { x, y: x, zoom });
      expect(wrong, `camera at ${x}, zoom ${zoom}`).toEqual([]);
      expect(drawn).toBe(1366 * 768);
    }
});

test("repeat fills the view of a camera with a perspective, up to the horizon when it sees it", async ({
  page,
}) => {
  await open(page);
  await call(page, "add", { scenery: [{ image: art("one.png"), repeat: "both" }] });
  for (const lean of [0, 0.8, -0.8]) {
    await call(page, "far", 300, lean);
    expect(await extent(page, BACK), `lean ${lean}`).toEqual([-200, -100, 400, 200]);
  }
  // Far from (0, 0), with a `near` that leaves few digits to the matrices.
  await call(page, "far", 1000, 0, 5000, 0.01);
  expect(await extent(page, BACK)).toEqual([-200, -100, 400, 200]);
  // The horizon is at 1.3 - PI / 2 from the middle. A camera sees up to its `far`: a little under it.
  await call(page, "far", 300, 1.3);
  const [left, top = 0, width, height = 0] = await extent(page, BACK);
  expect([left, width, top + height]).toEqual([-200, 400, 100]);
  const horizon = (-Math.tan(Math.PI / 2 - 1.3) * 100) / Math.tan(0.5);
  expect(top - horizon).toBeGreaterThan(0);
  expect(top - horizon).toBeLessThan(40);
});

test("maps and pictures of scenery are in one order, and a picture without end is one draw call", async ({
  page,
}) => {
  await open(page);
  const sky = { image: art("one.png"), repeat: "both" } as const;
  const id = Number(await call(page, "add", { tiles: [mapOf([8], 1, 1)], scenery: [sky] }));
  const red = async () => (await colours(page, [[8, 8]]))[0]?.slice(1, 3);
  expect(await red()).toBe("0f");
  expect((await call(page, "info"))[0]).toBe(2);
  await call(page, "set", id, 0, { order: 1 });
  expect(await red()).toBe("78");
  await call(page, "set", id, 1, { order: 2 });
  expect(await red()).toBe("0f");
  const box = { w: 400, h: 400, color: "#00ff00" } as const;
  await call(page, "add", { box, scenery: [{ image: art("one.png"), at: [0, 0], front: true }] });
  expect(
    await colours(page, [
      [8, 8],
      [24, 24],
    ]),
  ).toEqual(["#0f0000", "#00ff00"]);
});

test("the boxes of buildTilemapPhysicsChunks cover the drawn tiles, with the same object and the same place", async ({
  page,
}) => {
  await open(page);
  const level = gridOf(40, 30, true);
  // The map starts in the view, and goes out of it.
  const boxes = await call(page, "solid", { ...mapOf([], 0, 0), grid: level, at: [-150, -70] });
  const points = Array.from(
    { length: 80_000 },
    (_, i) => [(i % 400) - 199.5, Math.floor(i / 400) - 99.5] as const,
  );
  const solid = points.map(([x, y]) =>
    boxes.some(([x0, y0, x1, y1]) => x > x0 && x < x1 && y > y0 && y < y1),
  );
  expect(new Set(solid).size, "boxes and holes in the view").toBe(2);
  const seen = await colours(page, points);
  expect(seen.filter((colour, i) => (colour !== BACK) !== solid[i])).toEqual([]);
});
