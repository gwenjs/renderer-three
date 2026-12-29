/** `useImage` and `preloadImage` of `@gwenjs/renderer-three/visual` (#28), read on the pixels. */
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { BACK, add, call } from "../support/board.js";
import { png } from "../support/png.js";
import type { Pixel } from "../support/png.js";
import { colours, extent, frames } from "../support/screen.js";

const [RED, GREEN, BLUE, WHITE] = ["#ff0000", "#00ff00", "#0000ff", "#ffffff"] as const;
const [R, G, B, W]: readonly Pixel[] = [
  [255, 0, 0, 255],
  [0, 255, 0, 255],
  [0, 0, 255, 255],
  [255, 255, 255, 255],
];
if (R === undefined || G === undefined || B === undefined || W === undefined) throw new Error();

/** 40 by 20. Red and green over white and blue, 20 by 10 each. */
const sheet = png(40, 20, (x, y) => (y < 10 ? (x < 20 ? R : G) : x < 20 ? W : B));
const FILES: Record<string, Buffer> = {
  "sheet.png": sheet,
  "slow.png": sheet,
  "grey.png": png(10, 10, (x) => [128, 128, 128, x < 5 ? 255 : 0]),
  "later.png": png(10, 10, () => B),
  "glass.png": png(10, 10, () => [255, 255, 255, 128]),
  // White, then red that nobody can see.
  "edge.png": png(2, 1, (x) => (x === 0 ? W : [255, 0, 0, 0])),
  "pair.png": png(2, 1, (x) => (x === 0 ? R : G)),
};

const art = (name: string) => ({ kind: "image", key: name, url: `/art/${name}` }) as const;
const SHEET = art("sheet.png");

/** The files that wait for `open`, and how many times each file was asked. */
let gates = new Map<string, () => void>();
let asked = new Map<string, number>();
let problems: string[] = [];

/** `name` waits for `open(name)` before it is sent. */
const hold = async (page: Page, name: string): Promise<void> => {
  const opened = new Promise<void>((done) => gates.set(name, done));
  await page.route(`**/art/${name}`, async (route) => {
    await opened;
    await route.fallback();
  });
};
const open = async (page: Page, name: string): Promise<void> => {
  const answered = page.waitForResponse(`**/art/${name}`);
  gates.get(name)?.();
  await (await answered).finished();
  await frames(page, 6);
};

test.beforeEach(async ({ page }) => {
  gates = new Map();
  asked = new Map();
  problems = [];
  page.on("pageerror", (error) => problems.push(error.message));
  page.on("console", (line) => {
    if (line.text().includes("THREE")) problems.push(line.text());
  });
  await page.route("**/art/*", async (route) => {
    const name = route.request().url().split("/").at(-1) ?? "";
    asked.set(name, (asked.get(name) ?? 0) + 1);
    const body = FILES[name];
    await (body
      ? route.fulfill({ contentType: "image/png", body })
      : route.fulfill({ status: 404 }));
  });
  await page.addInitScript(() => {
    const proto = WebGL2RenderingContext.prototype;
    const { clear, createTexture, deleteTexture, drawElements } = proto;
    const live = new Set<WebGLTexture>();
    proto.createTexture = function create() {
      const made = createTexture.call(this);
      live.add(made);
      return made;
    };
    proto.deleteTexture = function remove(texture) {
      if (texture !== null) live.delete(texture);
      deleteTexture.call(this, texture);
    };
    window.boardDraws = [];
    // One view, so one clear for each picture of the page.
    let pictures = 0;
    proto.clear = function wipe(mask) {
      pictures += 1;
      clear.call(this, mask);
    };
    proto.drawElements = function draw(...given) {
      window.boardDraws?.push(pictures);
      drawElements.apply(this, given);
    };
    window.boardTextures = live;
  });
  await start(page);
});

/** Open the board, with the pictures that most tests draw. */
async function start(page: Page): Promise<void> {
  await page.goto("http://127.0.0.1:4183/");
  await page.waitForFunction(() => window.boardLab?.stop !== undefined);
  for (const name of ["sheet.png", "grey.png", "glass.png", "edge.png", "pair.png"])
    expect(await call(page, "preload", `/art/${name}`)).toBeUndefined();
}

test.afterEach(() => expect(problems).toEqual([]));

declare global {
  interface Window {
    /** Live WebGL textures of the page: created and not yet deleted. */
    boardTextures?: Set<WebGLTexture>;
    /** The number of the frame of each draw call, counted on the page. */
    boardDraws?: number[];
  }
}

const textures = (page: Page): Promise<number> =>
  page.evaluate(() => window.boardTextures?.size ?? -1);

test("a picture has the size and the colours of its file, one unit for one pixel, and y goes down", async ({
  page,
}) => {
  await add(page, { at: [100, 50], images: [{ image: SHEET }] });
  expect(await extent(page, BACK)).toEqual([80, 40, 40, 20]);
  const at = [
    [81, 41],
    [118, 41],
    [81, 58],
    [118, 58],
  ] as const;
  expect(await colours(page, at)).toEqual([RED, GREEN, WHITE, BLUE]);
});

test("a side that is not given comes from the frame, from the ratio, or from one copy", async ({
  page,
}) => {
  const size = async () => (await extent(page, BACK)).slice(2);
  const cases = [
    [{ frame: [20, 0, 20, 10] }, [20, 10]],
    [{ w: 80 }, [80, 40]],
    [{ h: 10 }, [20, 10]],
    [{ w: 60, frame: [0, 0, 20, 20] }, [60, 60]],
    [{ w: 30, h: 50 }, [30, 50]],
    [{ repeat: [16, 8] }, [16, 8]],
    [{ w: 64, repeat: [16, 8] }, [64, 8]],
    [{ h: 24, repeat: [16, 8] }, [16, 24]],
  ] as const;
  for (const [look, expected] of cases) {
    const id = await add(page, { images: [{ image: SHEET, ...look }] });
    expect(await size(), JSON.stringify(look)).toEqual(expected);
    await call(page, "remove", id);
  }
  const id = await add(page, { images: [{ image: SHEET, w: 80 }] });
  await call(page, "changeImage", id, 0, { w: 40 });
  expect(await size()).toEqual([40, 20]);
  await call(page, "changeImage", id, 0, { frame: [0, 0, 10, 20] });
  expect(await size()).toEqual([40, 80]);
  await call(page, "changeImage", id, 0, { h: 10 });
  expect(await size()).toEqual([40, 10]);
});

test("repeat starts at the top left of the box, whatever the anchor, and cuts the last copy", async ({
  page,
}) => {
  const id = await add(page, { images: [{ image: SHEET, w: 36, h: 15, repeat: [20, 10] }] });
  const inBox = (left: number, top: number) =>
    [
      [left + 2, top + 2],
      [left + 12, top + 2],
      [left + 2, top + 7],
      [left + 22, top + 2],
      [left + 34, top + 2],
      [left + 12, top + 12],
    ] as const;
  const copies = [RED, GREEN, WHITE, RED, GREEN, GREEN];
  expect(await extent(page, BACK)).toEqual([-18, -7, 36, 15]);
  expect(await colours(page, inBox(-18, -7))).toEqual(copies);
  await call(page, "changeImage", id, 0, { anchor: [0, 0] });
  expect(await colours(page, inBox(0, 0))).toEqual(copies);
  // The whole box is mirrored: the copy that is cut is on the left.
  await call(page, "changeImage", id, 0, { flipX: true });
  const mirrored = inBox(0, 0).map(([x, y]) => [35 - x, y] as const);
  expect(await colours(page, mirrored)).toEqual(copies);
  await call(page, "remove", id);
  // A box smaller than one copy shows the start of it.
  await add(page, { images: [{ image: SHEET, w: 10, h: 5, repeat: [20, 10] }] });
  const corners = [
    [-5, -2],
    [4, -2],
    [-5, 1],
    [4, 1],
  ] as const;
  expect(await colours(page, corners)).toEqual([RED, RED, RED, RED]);
});

test("repeat fills the size that was asked, even when it is no whole number of copies or pixels of the file", async ({
  page,
}) => {
  for (const [w, h, repeat] of [
    [60, 60, [128, 64]],
    [61, 37, [13, 7]],
  ] as const) {
    const id = await add(page, { images: [{ image: SHEET, w, h, repeat, anchor: [0, 0] }] });
    expect(await extent(page, BACK)).toEqual([0, 0, w, h]);
    await call(page, "remove", id);
  }
});

test("a frame that repeats takes no colour from the rest of the file, on any edge", async ({
  page,
}) => {
  // On half a pixel, the centre of a pixel falls on the edge of the copies.
  await add(page, {
    at: [0.5, 0.5],
    images: [
      { image: SHEET, frame: [20, 0, 20, 10], w: 200, h: 120, repeat: [50, 30] },
      { image: SHEET, frame: [20, 0, 20, 10], w: 100, h: 60, anchor: [0.5, 2], flipX: true },
    ],
  });
  const points = Array.from({ length: 280 * 200 }, (_, i): [number, number] => [
    (i % 280) - 140,
    Math.floor(i / 280) - 140,
  ]);
  expect(new Set(await colours(page, points))).toEqual(new Set([GREEN, BACK]));
});

test("with antialias, the edge of a turned picture takes no colour from the other edge", async ({
  page,
}) => {
  // What the `antialias` option of the renderer asks for.
  await page.addInitScript(() => {
    const canvas = HTMLCanvasElement.prototype;
    const { getContext } = canvas;
    Object.assign(canvas, {
      getContext(this: HTMLCanvasElement, kind: string, options?: object) {
        return getContext.call(this, kind, { ...options, antialias: true });
      },
    });
  });
  await start(page);
  const image = art("pair.png");
  await add(page, { at: [0.3, 0.3], turn: 0.1, images: [{ image, w: 80, pixelated: true }] });
  const left = Array.from(
    { length: 60 * 30 },
    (_, i) => [(i % 30) - 50, Math.floor(i / 30) - 30] as const,
  );
  const seen = await colours(page, left);
  expect(seen).toContain(RED);
  // Softer than red, so the option is on.
  expect(new Set(seen).size).toBeGreaterThan(2);
  const green = (hex: string) => Number.parseInt(hex.slice(3, 5), 16);
  expect(seen.filter((hex) => green(hex) > 0x20)).toEqual([]);
});

test("a file larger than the limit of the GPU keeps its size and its parts", async ({ page }) => {
  await page.addInitScript(() => {
    const proto = WebGL2RenderingContext.prototype;
    const { getParameter } = proto;
    proto.getParameter = function limit(name) {
      return name === proto.MAX_TEXTURE_SIZE ? 16 : getParameter.call(this, name);
    };
  });
  await start(page);
  await add(page, { images: [{ image: SHEET, frame: [0, 10, 20, 10] }] });
  expect(problems.splice(0)).toEqual([expect.stringContaining("Texture has been resized")]);
  expect(await extent(page, BACK)).toEqual([-10, -5, 20, 10]);
  // The last two are on the edges beside blue and beside red.
  const inside = [
    [-8, 0],
    [0, 0],
    [9, 0],
    [0, -5],
  ] as const;
  expect(await colours(page, inside)).toEqual([WHITE, WHITE, WHITE, WHITE]);
});

test("a picture with a side of zero or less, of its box, its part or a copy, draws nothing", async ({
  page,
}) => {
  const looks = [
    { w: 0 },
    { w: 0, h: 40 },
    { w: 40, h: -1 },
    { w: 40, h: 40, frame: [0, 0, 0, 10] },
    { repeat: [0, 0] },
    { w: 40, h: 40, repeat: [0, 0] },
    { w: 40, h: 40, repeat: [0, 10] },
    { w: 40, h: 40, repeat: [10, -10] },
  ] as const;
  for (const look of looks) {
    const id = await add(page, { images: [{ image: SHEET, ...look }] });
    expect(await extent(page, BACK), JSON.stringify(look)).toEqual([]);
    await call(page, "remove", id);
  }
  expect(await call(page, "errors")).toEqual([]);
});

test("a flip mirrors the picture and does not move the box", async ({ page }) => {
  const id = await add(page, { images: [{ image: SHEET, anchor: [0, 0], flipX: true }] });
  const at = [
    [5, 5],
    [35, 5],
    [5, 15],
    [35, 15],
  ] as const;
  expect(await extent(page, BACK)).toEqual([0, 0, 40, 20]);
  expect(await colours(page, at)).toEqual([GREEN, RED, BLUE, WHITE]);
  await call(page, "changeImage", id, 0, { flipX: false, flipY: true });
  expect(await extent(page, BACK)).toEqual([0, 0, 40, 20]);
  expect(await colours(page, at)).toEqual([WHITE, BLUE, RED, GREEN]);
  // On half a pixel, the centres of the outer pixels are on the edges of the box.
  await call(page, "remove", id);
  await add(page, { at: [0.5, 0.5], images: [{ image: SHEET, flipX: true }] });
  const [left = 0, top = 0, width = 0, height = 0] = await extent(page, BACK);
  const corners = [
    [left, top],
    [left + width - 1, top],
    [left, top + height - 1],
    [left + width - 1, top + height - 1],
  ] as const;
  expect(await colours(page, corners)).toEqual([GREEN, RED, BLUE, WHITE]);
});

test("tint multiplies the values of the file as they are written, keeps what is clear, and goes away with undefined", async ({
  page,
}) => {
  const id = await add(page, { images: [{ image: art("grey.png"), w: 40, tint: "#f80" }] });
  const at = [
    [-15, 0],
    [15, 0],
  ] as const;
  // 128 * 136 / 255 is 68: no change to linear light, before or after.
  expect(await colours(page, at)).toEqual(["#804400", BACK]);
  await call(page, "changeImage", id, 0, { tint: undefined });
  expect(await colours(page, at)).toEqual(["#808080", BACK]);
});

test("a tint and clear pixels mix with what is behind as CSS does", async ({ page }) => {
  await add(page, { images: [{ image: SHEET, tint: "#804020" }] });
  expect(
    await colours(page, [
      [-10, -5],
      [10, -5],
      [-10, 5],
    ]),
  ).toEqual(["#800000", "#004000", "#804020"]);
  await add(page, { at: [100, 0], images: [{ image: art("glass.png") }] });
  await add(page, { at: [200, 0], images: [{ image: SHEET, opacity: 0.2 }] });
  // 255 * 128 / 255 + 32 * 127 / 255, then 255 * 0.2 + 32 * 0.8.
  expect(
    await colours(page, [
      [100, 0],
      [190, 5],
    ]),
  ).toEqual(["#909090", "#4d4d4d"]);
  // Between white and clear red, the filter gives white that fades: no red.
  await add(page, { at: [0, 100], images: [{ image: art("edge.png"), w: 80 }] });
  const fade = await colours(
    page,
    Array.from({ length: 80 }, (_, i) => [i - 40, 100] as const),
  );
  expect(new Set(fade).size).toBeGreaterThan(20);
  for (const colour of fade) expect(colour).toMatch(/^#(..)\1\1$/);
});

test("a file of another origin is drawn when its server allows it", async ({ page }) => {
  await page.route("http://cdn.test/sheet.png", (route) =>
    route.fulfill({
      contentType: "image/png",
      body: sheet,
      headers: { "access-control-allow-origin": "*" },
    }),
  );
  const url = "http://cdn.test/sheet.png";
  expect(await call(page, "preload", url)).toBeUndefined();
  await add(page, { images: [{ image: { kind: "image", key: "cdn", url } }] });
  expect(await colours(page, [[-10, -5]])).toEqual([RED]);
});

test("pixelated keeps hard pixels, for the life of the look", async ({ page }) => {
  const image = art("pair.png");
  const at = [
    [-2, 0],
    [1, 0],
  ] as const;
  const hard = await add(page, { images: [{ image, w: 80, pixelated: true }] });
  expect(await colours(page, at)).toEqual([RED, GREEN]);
  await call(page, "changeImage", hard, 0, { pixelated: false });
  expect(await colours(page, at)).toEqual([RED, GREEN]);
  await call(page, "remove", hard);
  await add(page, { images: [{ image, w: 80 }] });
  const soft = await colours(page, at);
  expect(soft).not.toContain(RED);
  expect(soft).not.toContain(GREEN);
});

test("for equal orders the last look made is in front, a box or a picture, and one file is one draw call", async ({
  page,
}) => {
  await add(page, { looks: [{ w: 80, h: 80, color: BLUE }] });
  await add(page, { images: [{ image: SHEET, w: 60, h: 60 }] });
  await add(page, { looks: [{ w: 20, h: 20, color: "#ff0" }] });
  const at = [
    [35, -35],
    [25, -25],
    [0, 0],
  ] as const;
  expect(await colours(page, at)).toEqual([BLUE, GREEN, "#ffff00"]);
  await page.evaluate((image) => {
    for (let i = 0; i < 100; i += 1) {
      window.boardLab?.add?.({ at: [i * 4 - 200, 100], looks: [], images: [{ image, order: 1 }] });
    }
  }, SHEET);
  await frames(page);
  const perFrame = await page.evaluate(() => {
    const last = window.boardDraws?.at(-1);
    return window.boardDraws?.filter((frame) => frame === last).length;
  });
  // Box, picture and box at order 0, then the hundred pictures of one file.
  expect(perFrame).toBe(4);
});

test("a picture that loads is not drawn, then it is there with the look of the moment, after one request for ten actors", async ({
  page,
}) => {
  await hold(page, "slow.png");
  const ids: number[] = [];
  for (let i = 0; i < 10; i += 1)
    ids.push(await add(page, { images: [{ image: art("slow.png") }] }));
  expect(await extent(page, BACK)).toEqual([]);
  for (const id of ids)
    await call(page, "changeImage", id, 0, { frame: [20, 0, 20, 20], w: 40, flipY: true });
  await open(page, "slow.png");
  expect(await extent(page, BACK)).toEqual([-20, -20, 40, 40]);
  expect(
    await colours(page, [
      [0, -15],
      [0, 15],
    ]),
  ).toEqual([BLUE, GREEN]);
  expect(asked.get("slow.png")).toBe(1);
});

test("set of a picture that is not there takes the old one away, and a load that ends too late shows nothing", async ({
  page,
}) => {
  await hold(page, "slow.png");
  await hold(page, "later.png");
  const id = await add(page, { images: [{ image: SHEET }] });
  await call(page, "changeImage", id, 0, { image: art("slow.png") });
  expect(await extent(page, BACK)).toEqual([]);
  await call(page, "changeImage", id, 0, { image: art("later.png") });
  await open(page, "slow.png");
  expect(await extent(page, BACK)).toEqual([]);
  await open(page, "later.png");
  expect(await extent(page, BACK)).toEqual([-5, -5, 10, 10]);
  expect(await colours(page, [[0, 0]])).toEqual([BLUE]);
});

test("a file that does not load draws nothing and is one error, whatever the number of actors", async ({
  page,
}) => {
  await hold(page, "none.png");
  for (let i = 0; i < 10; i += 1) await add(page, { images: [{ image: art("none.png") }] });
  // Asked by a look that has another picture since: the file is missing all the same.
  await hold(page, "gone.png");
  const other = await add(page, { images: [{ image: art("gone.png") }] });
  await call(page, "changeImage", other, 0, { image: art("none.png") });
  await open(page, "gone.png");
  expect(await call(page, "errors")).toEqual(["RENDERER:IMAGE_LOAD_FAILED /art/gone.png"]);
  await open(page, "none.png");
  const failure = "RENDERER:IMAGE_LOAD_FAILED /art/none.png";
  expect((await call(page, "errors")).slice(1)).toEqual([failure]);
  expect(await extent(page, BACK)).toEqual([]);
  // No new request for a change of the same look, as an animation makes at each frame.
  await call(page, "changeImage", other, 0, { w: 50 });
  await call(page, "changeImage", other, 0, { frame: [0, 0, 5, 5] });
  expect(asked.get("none.png")).toBe(1);
  // The next look asks for the file again.
  await add(page, { images: [{ image: art("none.png") }] });
  await expect.poll(async () => (await call(page, "errors")).slice(1)).toEqual([failure, failure]);
  expect(asked.get("none.png")).toBe(2);
  expect(await call(page, "preload", "/art/other.png")).toBe("RENDERER:IMAGE_LOAD_FAILED");
  expect(await call(page, "errors")).toHaveLength(3);
});

test("a file that does not load is no error once its actor is gone, or the engine", async ({
  page,
}) => {
  await hold(page, "none.png");
  await hold(page, "half.png");
  await hold(page, "nothing.png");
  const id = await add(page, { images: [{ image: art("none.png") }, { image: art("half.png") }] });
  await add(page, { images: [{ image: art("half.png") }] });
  await call(page, "remove", id);
  await open(page, "none.png");
  expect(await call(page, "errors")).toEqual([]);
  // One of its two actors is still there.
  await open(page, "half.png");
  expect(await call(page, "errors")).toEqual(["RENDERER:IMAGE_LOAD_FAILED /art/half.png"]);
  await add(page, { images: [{ image: art("nothing.png") }] });
  await call(page, "stop");
  await open(page, "nothing.png");
  expect(await call(page, "errors")).toHaveLength(1);
});

test("a preloaded picture is drawn in the first frame of its actor", async ({ page }) => {
  await hold(page, "slow.png");
  /** How many draw calls the first frame of an actor has: a box, and a picture that is there. */
  const first = async (name: string) => {
    await page.evaluate(() => window.boardDraws?.splice(0));
    const looks = [{ w: 80, h: 80, color: WHITE }] as const;
    const id = await add(page, { looks, images: [{ image: art(name) }] });
    const calls = await page.evaluate(
      () => window.boardDraws?.filter((frame, _, all) => frame === all[0]).length,
    );
    return { id, calls };
  };
  // The control: with no preload, the first frame has the box alone.
  const { id, calls } = await first("slow.png");
  expect(calls).toBe(1);
  await open(page, "slow.png");
  await call(page, "remove", id);
  expect(await call(page, "preload", "/art/later.png")).toBeUndefined();
  expect((await first("later.png")).calls).toBe(2);
  expect(await colours(page, [[0, 0]])).toEqual([BLUE]);
});

test("one texture for each file, freed at the end of the engine and not before", async ({
  page,
}) => {
  await add(page, { at: [0, 100], looks: [{ w: 4, h: 4, color: GREEN }] });
  const before = await textures(page);
  const ids = [
    await add(page, { images: [{ image: SHEET }, { image: SHEET, pixelated: true }] }),
    await add(page, { images: [{ image: art("pair.png") }] }),
  ];
  expect(await textures(page)).toBe(before + 2);
  for (const id of ids) await call(page, "remove", id);
  expect(await textures(page)).toBe(before + 2);
  await call(page, "stop");
  expect(await textures(page)).toBe(before);
});

test("a picture is not drawn while the scene of its actor sleeps, and it comes back", async ({
  page,
}) => {
  await add(page, { images: [{ image: SHEET }] });
  await call(page, "push", "cave");
  expect(await extent(page, BACK)).toEqual([]);
  await call(page, "back");
  expect(await extent(page, BACK)).toEqual([-20, -10, 40, 20]);
});
