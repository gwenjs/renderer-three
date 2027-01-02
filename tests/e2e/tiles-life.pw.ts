/** When a map of `useTiles` is there, and what is over what (#71). */
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import type { TilesLook } from "@gwenjs/renderer-three/backdrop";
import { art, call, compare, gridOf, mapOf, open } from "../support/level.js";
import { colours, extent, frames } from "../support/screen.js";

const SHEET = art("sheet.png");
const [BACK, GREEN] = ["#0000ff", "#00ff00"] as const;
/** A map of `side` by `side` tiles, all the tile `n`: its red says which one. */
const flat = (n: number, side = 4, look: Partial<TilesLook> = {}): TilesLook => ({
  ...mapOf(
    Array.from({ length: side * side }, () => n),
    side,
    side,
  ),
  ...look,
});

test.use({ viewport: { width: 400, height: 200 } });

/** The tile that is seen at a place, 0 for none. */
async function tileAt(page: Page, x = 8, y = 8): Promise<number> {
  const [colour = ""] = await colours(page, [[x, y]]);
  return Number.parseInt(colour.slice(1, 3), 16) / 15;
}

for (const parallax of [
  [1, 1],
  [0.5, 0.25],
] as const)
  test(`in two viewports, each camera sees the map at its place, with a parallax of ${parallax.join(" and ")}`, async ({
    page,
  }) => {
    await open(page);
    await call(page, "split");
    const look = {
      grid: gridOf(6, 5),
      image: SHEET,
      at: [-31, -17],
      parallax,
      pixelated: true,
    } as const;
    await call(page, "add", { tiles: [look] });
    const sights = [
      { x: 20, y: 10, zoom: 1.5, turn: 0.3, from: 0, to: 200 },
      { x: -30, y: 4, zoom: 0.75, turn: 0, from: 200, to: 400 },
    ];
    for (const [i, { x, y, zoom, turn }] of sights.entries())
      await call(page, "look", x, y, zoom, turn, i === 0 ? "main" : "right");
    for (const sight of sights) {
      const { drawn, wrong } = await compare(page, look, sight);
      expect(drawn).toBeGreaterThan(1000);
      expect(wrong).toEqual([]);
    }
  });

test("in two viewports, a map is at the place of a box of the actors", async ({ page }) => {
  await open(page);
  await call(page, "split");
  // The cameras of the tests before.
  await call(page, "look", 20, 10, 1.5, 0.3);
  await call(page, "look", -30, 4, 0.75, 0, "right");
  const grid = gridOf(6, 5);
  // The box takes the same rectangle: with the map in front nothing of it is seen, and the reverse.
  const pixels = Array.from(
    { length: 80_000 },
    (_, i) => [(i % 400) - 199.5, Math.floor(i / 400) - 99.5] as const,
  );
  const box = { w: 96, h: 80, anchor: [0, 0], color: GREEN } as const;
  for (const front of [true, false]) {
    const look = { grid, image: SHEET, at: [-31, -17], front } as const;
    const id = Number(await call(page, "add", { tiles: [look], box, at: [-31, -17] }));
    const seen = new Set(await colours(page, pixels));
    expect(seen.has(GREEN)).toBe(!front);
    if (front) expect(seen.size).toBeGreaterThan(100);
    else expect(seen).toEqual(new Set([BACK, GREEN]));
    await call(page, "remove", id);
  }
});

test("with no camera, (0, 0) is the centre of each viewport at zoom 1", async ({ page }) => {
  await open(page);
  await call(page, "blind");
  await call(page, "add", { tiles: [flat(2)] });
  expect(await extent(page, BACK)).toEqual([0, 0, 64, 64]);
  await call(page, "split");
  expect(await extent(page, BACK)).toEqual([-100, 0, 264, 64]);
});

test("behind and in front of every look, then by order, then the one made last", async ({
  page,
}) => {
  await open(page);
  const box = { w: 400, h: 400, color: GREEN } as const;
  const looks = { tiles: [flat(1), flat(2), flat(3, 4, { order: -1 })] };
  const id = Number(await call(page, "add", looks));
  expect(await tileAt(page)).toBe(2);
  await call(page, "set", id, 2, { order: 0.5 });
  expect(await tileAt(page)).toBe(3);
  await call(page, "set", id, 0, { order: 0.5 });
  expect(await tileAt(page)).toBe(3);
  await call(page, "set", id, 1, { order: 9 });
  expect(await tileAt(page)).toBe(2);
  const wall = Number(await call(page, "add", { box: { ...box, order: -1000 } }));
  expect(await colours(page, [[8, 8]])).toEqual([GREEN]);
  await call(page, "remove", wall);
  await call(page, "add", {
    box: { ...box, order: 1000 },
    tiles: [flat(4, 4, { front: true, order: -5 })],
  });
  expect(await tileAt(page)).toBe(4);
});

test("set moves, fades and hides the map, and changes only what it is given", async ({ page }) => {
  await open(page);
  const id = Number(await call(page, "add", { tiles: [flat(16, 2, { at: [10, 20] })] }));
  expect(await extent(page, BACK)).toEqual([10, 20, 32, 32]);
  await call(page, "set", id, 0, { at: [-40, 0] });
  expect(await extent(page, BACK)).toEqual([-40, 0, 32, 32]);
  await call(page, "set", id, 0, { opacity: 0.5 });
  expect(await extent(page, BACK)).toEqual([-40, 0, 32, 32]);
  const [half = ""] = await colours(page, [[-40, 0]]);
  // Half of the red of the tile 16, 240, and half of the blue of the background.
  expect(
    [half.slice(1, 3), half.slice(5)].map((hex) => Math.abs(Number.parseInt(hex, 16) - 124) < 6),
  ).toEqual([true, true]);
  await call(page, "set", id, 0, { visible: false });
  expect(await extent(page, BACK)).toEqual([]);
  await call(page, "set", id, 0, { parallax: [0, 0] });
  expect(await extent(page, BACK)).toEqual([]);
  await call(page, "set", id, 0, { visible: true });
  await call(page, "look", 70, 30);
  expect(await extent(page, BACK)).toEqual([-40, 0, 32, 32]);
});

test("nothing is drawn before the picture is there, then the last value given wins, with the tiles of the call", async ({
  page,
}) => {
  await open(page);
  let send = (): void => {};
  const sent = new Promise<void>((done) => (send = done));
  await page.route("**/art/slow.png", async (route) => {
    await sent;
    await route.fallback();
  });
  const late = flat(5, 2, { image: art("slow.png") });
  const id = Number(await call(page, "add", { tiles: [late], spoil: true }));
  await call(page, "set", id, 0, { at: [5, 5] });
  await call(page, "set", id, 0, { at: [-30, -20] });
  await frames(page, 5);
  expect(await extent(page, BACK)).toEqual([]);
  send();
  await expect.poll(() => extent(page, BACK)).toEqual([-30, -20, 32, 32]);
  // The first tile of the array is 7 since the call.
  expect(await tileAt(page, -20, -10)).toBe(5);
});

test("it leaves with its actor, its scene and its system, and waits with them", async ({
  page,
}) => {
  await open(page);
  const id = Number(await call(page, "add", { tiles: [flat(1)] }));
  expect(await tileAt(page)).toBe(1);
  // The level sleeps under the cave.
  const looks = { scene: flat(2, 2), system: flat(3, 2, { at: [40, 0] }) };
  expect(await call(page, "push", looks)).toBe(true);
  expect([await tileAt(page), await tileAt(page, 48), await tileAt(page, 8, 48)]).toEqual([
    2, 3, 0,
  ]);
  expect(await call(page, "back")).toBe(true);
  expect([await tileAt(page), await tileAt(page, 72)]).toEqual([1, 0]);
  await call(page, "remove", id);
  expect(await extent(page, BACK)).toEqual([]);
  const pooled = Number(await call(page, "take", { tiles: [flat(4)] }));
  expect(await tileAt(page)).toBe(4);
  await call(page, "release", pooled);
  expect(await extent(page, BACK)).toEqual([]);
});

test("an actor that ends frees all but the picture of its maps", async ({ page }) => {
  await open(page);
  const [, geometries = Number.NaN, textures = Number.NaN, programs] = await call(page, "info");
  for (let i = 0; i < 3; i += 1) {
    const id = Number(await call(page, "add", { tiles: [flat(1), flat(2)] }));
    expect(await call(page, "info")).not.toEqual([0, geometries, textures + 1, programs]);
    await call(page, "remove", id);
    expect(await call(page, "info")).toEqual([0, geometries, textures + 1, programs]);
  }
});

test("a picture that does not load comes once on engine.errors, for two maps", async ({ page }) => {
  await open(page);
  const lost = flat(1, 2, { image: art("lost.png") });
  await call(page, "add", { tiles: [lost, lost] });
  await expect.poll(async () => (await call(page, "errors")).length).toBeGreaterThan(0);
  await frames(page, 5);
  expect(await call(page, "errors")).toEqual([
    'RENDERER:IMAGE_LOAD_FAILED The picture "/art/lost.png" is not drawn.',
  ]);
  expect(await extent(page, BACK)).toEqual([]);
});

for (const first of ["the pause", "the modal"] as const) {
  test(`an actor paused by the game, then covered by a modal, comes back when it goes on: ${first} ends first`, async ({
    page,
  }) => {
    await open(page);
    const box = { w: 32, h: 32, color: GREEN } as const;
    const left = { tiles: [flat(16, 2, { at: [-150, -16] })], box, at: [-80, 0] } as const;
    const right = { tiles: [flat(16, 2, { at: [60, -16] })], box, at: [140, 0] } as const;
    const id = Number(await call(page, "add", left));
    await call(page, "add", right);
    const ALL = [-150, -16, 306, 32];
    /** The actor beside it, which the game does not pause: its map, then its box. */
    const OTHER = [60, -16, 96, 32];
    const seen = (): Promise<number[]> => extent(page, BACK);
    const both = async (): Promise<void> => {
      expect(await seen()).toEqual(ALL);
      expect(await tileAt(page, -134, 0)).toBe(16);
      expect(await colours(page, [[-80, 0]])).toEqual([GREEN]);
    };
    await both();
    await call(page, "hold", id);
    expect(await seen(), "paused").toEqual(OTHER);
    expect(await call(page, "cover")).toBe(true);
    expect(await seen(), "paused, under the modal").toEqual(OTHER);
    if (first === "the modal") {
      expect(await call(page, "back")).toBe(true);
      expect(await seen(), "the modal is closed, the actor is still paused").toEqual(OTHER);
      await call(page, "goOn");
      await both();
      return;
    }
    await call(page, "goOn");
    await both();
    expect(await call(page, "back")).toBe(true);
    await both();
  });
}
