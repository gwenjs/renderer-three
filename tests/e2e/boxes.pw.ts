/** `useBox` of `@gwenjs/renderer-three/visual` (#28), read on the pixels of a built game in Chromium. */
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import type { BoardLab, PieceProps } from "../../fixtures/app-2d-boxes/src/plugins/lab.js";
import { colours, frames } from "../support/screen.js";

const BACK = "#202020";
const [RED, GREEN, BLUE] = ["#ff0000", "#00ff00", "#0000ff"] as const;

declare global {
  interface Window {
    /** Live WebGL buffers of the page: created and not yet deleted. */
    boardBuffers?: Set<WebGLBuffer>;
    /** How many WebGL buffers the page created. */
    boardBuffersMade?: number;
  }
}

let problems: string[] = [];

test.beforeEach(async ({ page }) => {
  problems = [];
  page.on("pageerror", (error) => problems.push(error.message));
  page.on("console", (line) => {
    if (line.text().includes("THREE")) problems.push(line.text());
  });
  await page.addInitScript(() => {
    const live = new Set<WebGLBuffer>();
    const proto = WebGL2RenderingContext.prototype;
    const { createBuffer, deleteBuffer } = proto;
    window.boardBuffersMade = 0;
    proto.createBuffer = function create(this: WebGL2RenderingContext) {
      window.boardBuffersMade = (window.boardBuffersMade ?? 0) + 1;
      const buffer = createBuffer.call(this);
      live.add(buffer);
      return buffer;
    };
    proto.deleteBuffer = function remove(this: WebGL2RenderingContext, buffer) {
      if (buffer !== null) live.delete(buffer);
      deleteBuffer.call(this, buffer);
    };
    window.boardBuffers = live;
  });
  await page.goto("http://127.0.0.1:4183/");
  await page.waitForFunction(() => window.boardLab?.stop !== undefined);
});

test.afterEach(() => expect(problems).toEqual([]));

/** Call one function of the lab on the page, then let the game draw. */
async function call<K extends keyof BoardLab>(
  page: Page,
  name: K,
  ...args: Parameters<BoardLab[K]>
): Promise<Awaited<ReturnType<BoardLab[K]>>> {
  const result = await page.evaluate(
    async ([key, values]) => {
      const run: unknown = window.boardLab?.[key];
      if (typeof run !== "function") throw new Error(`no ${key}`);
      return run(...values);
    },
    [name, args] as const,
  );
  await frames(page);
  return result;
}

/** How many WebGL buffers of the page are alive. */
const buffers = (page: Page): Promise<number> =>
  page.evaluate(() => window.boardBuffers?.size ?? -1);

const add = (page: Page, props: Partial<PieceProps>): Promise<number> =>
  call(page, "add", { at: [0, 0], looks: [], ...props });

test("a box has its size, centred on its actor, and #rgb is the colour CSS gives it", async ({
  page,
}) => {
  await add(page, { at: [100, 50], looks: [{ w: 40, h: 20, color: "#c5a" }] });
  const inside = [
    [100, 50],
    [81, 41],
    [118, 58],
  ] as const;
  const outside = [
    [78, 50],
    [121, 50],
    [100, 38],
    [100, 61],
  ] as const;
  expect(await colours(page, inside)).toEqual(["#cc55aa", "#cc55aa", "#cc55aa"]);
  expect(await colours(page, outside)).toEqual([BACK, BACK, BACK, BACK]);
});

test("the anchor is the point of the box put on the actor", async ({ page }) => {
  await add(page, { looks: [{ w: 40, h: 20, color: GREEN, anchor: [0.5, 1] }] });
  await add(page, { at: [100, 0], looks: [{ w: 40, h: 20, color: BLUE, anchor: [0, 0] }] });
  const at = [
    [0, -18],
    [0, 2],
    [102, 2],
    [138, 18],
    [98, 2],
    [102, -2],
  ] as const;
  expect(await colours(page, at)).toEqual([GREEN, BACK, BLUE, BLUE, BACK, BACK]);
});

test("a box turns and scales with its actor, about the anchor", async ({ page }) => {
  await add(page, { turn: Math.PI / 2, looks: [{ w: 60, h: 10, color: GREEN, anchor: [0, 0.5] }] });
  await add(page, {
    at: [100, 0],
    scale: [-2, 3],
    looks: [{ w: 20, h: 10, color: BLUE, anchor: [0, 0.5] }],
  });
  // A quarter turn goes from x to y, which is down. The mirrored box goes to the left, twice as wide.
  const at = [
    [0, 55],
    [0, -5],
    [20, 0],
    [65, 0],
    [80, 13],
    [105, 0],
    [80, 18],
  ] as const;
  expect(await colours(page, at)).toEqual([GREEN, BACK, BACK, BLUE, BLUE, BACK, BACK]);
});

test("a higher order is in front, and 0.5 goes between 0 and 1", async ({ page }) => {
  await add(page, { looks: [{ w: 20, h: 20, color: RED, order: 1 }] });
  await add(page, { looks: [{ w: 60, h: 60, color: GREEN }] });
  await add(page, { looks: [{ w: 40, h: 40, color: BLUE, order: 0.5 }] });
  await add(page, { looks: [{ w: 80, h: 80, color: "#fff", order: -1 }] });
  const at = [
    [0, 0],
    [15, 0],
    [25, 0],
    [35, 0],
  ] as const;
  expect(await colours(page, at)).toEqual([RED, BLUE, GREEN, "#ffffff"]);
});

test("for equal orders the box made last is in front, not the one whose order was set last", async ({
  page,
}) => {
  const first = await add(page, { looks: [{ w: 40, h: 40, color: RED, order: 3 }] });
  await add(page, { looks: [{ w: 20, h: 20, color: GREEN }] });
  expect(await colours(page, [[0, 0]])).toEqual([RED]);
  await call(page, "change", first, 0, { order: 0 });
  expect(
    await colours(page, [
      [0, 0],
      [15, 0],
    ]),
  ).toEqual([GREEN, RED]);
});

test("a box that changes its order at every picture makes no new buffer", async ({ page }) => {
  const id = await add(page, {
    looks: [
      { w: 80, h: 80, color: RED },
      { w: 40, h: 40, color: GREEN, order: 1 },
      { w: 20, h: 20, color: BLUE, order: 2 },
    ],
  });
  const made = () => page.evaluate(() => window.boardBuffersMade);
  const before = await made();
  expect(before).toBeGreaterThan(0);
  // Sorted by place, as a game seen from above does: each box always has an order of its own.
  const sort = async (first: number, step: 1 | -1) => {
    for (const look of [0, 1, 2]) {
      await call(page, "change", id, look, { order: first + step * look });
    }
    return colours(page, [
      [0, 0],
      [15, 0],
      [35, 0],
    ]);
  };
  expect(await sort(10, 1)).toEqual([BLUE, GREEN, RED]);
  // The biggest one is in front now.
  expect(await sort(20, -1)).toEqual([RED, RED, RED]);
  expect(await sort(0.25, 1)).toEqual([BLUE, GREEN, RED]);
  expect(await made()).toBe(before);
  for (const look of [1, 2]) await call(page, "change", id, look, { order: 0.25 });
  await call(page, "remove", id);
  expect(await buffers(page)).toBe(0);
});

test("opacity mixes with what is behind, as CSS does", async ({ page }) => {
  await add(page, {
    looks: [
      { w: 40, h: 40, color: RED },
      { w: 40, h: 40, color: "#000", opacity: 0.5 },
    ],
  });
  const [mixed = ""] = await colours(page, [[0, 0]]);
  expect(["#7f0000", "#800000"]).toContain(mixed);
});

test("set changes the fields it is given and keeps the others", async ({ page }) => {
  const id = await add(page, { looks: [{ w: 40, h: 20, color: RED, anchor: [0, 0] }] });
  const at = [
    [2, 2],
    [38, 18],
    [2, 38],
  ] as const;
  await call(page, "change", id, 0, { h: 40, color: BLUE });
  expect(await colours(page, at)).toEqual([BLUE, BLUE, BLUE]);
  await call(page, "change", id, 0, { visible: false });
  expect(await colours(page, at)).toEqual([BACK, BACK, BACK]);
  await call(page, "change", id, 0, { visible: true });
  expect(await colours(page, at)).toEqual([BLUE, BLUE, BLUE]);
});

test("the box of an actor with no transform is at (0, 0), straight, at scale 1", async ({
  page,
}) => {
  await add(page, {
    at: [200, 100],
    turn: 1,
    scale: [2, 2],
    looks: [{ w: 10, h: 10, color: RED }],
  });
  await add(page, { at: null, looks: [{ w: 40, h: 20, color: GREEN }] });
  const at = [
    [0, 0],
    [18, 8],
    [-18, -8],
    [0, 12],
  ] as const;
  expect(await colours(page, at)).toEqual([GREEN, GREEN, GREEN, BACK]);
});

test("the boxes of an actor leave with it, and the last one frees its buffers", async ({
  page,
}) => {
  const looks = [
    { w: 40, h: 40, color: GREEN },
    { w: 20, h: 20, color: RED, order: 1 },
  ] as const;
  const [first, second] = [await add(page, { looks }), await add(page, { at: [100, 0], looks })];
  expect(await buffers(page)).toBeGreaterThan(0);
  await call(page, "remove", first);
  expect(
    await colours(page, [
      [0, 0],
      [100, 0],
      [115, 0],
    ]),
  ).toEqual([BACK, RED, GREEN]);
  await call(page, "remove", second);
  expect(await colours(page, [[100, 0]])).toEqual([BACK]);
  expect(await buffers(page)).toBe(0);
});

test("the end of the engine frees the buffers of the boxes that are left", async ({ page }) => {
  await add(page, { looks: [{ w: 40, h: 40, color: GREEN }] });
  expect(await buffers(page)).toBeGreaterThan(0);
  await call(page, "stop");
  expect(await buffers(page)).toBe(0);
  expect(await page.locator("canvas").count()).toBe(0);
});

test("a three.js object of the game is drawn between two orders", async ({ page }) => {
  await add(page, {
    looks: [
      { w: 80, h: 80, color: GREEN },
      { w: 20, h: 20, color: BLUE, order: 2 },
    ],
  });
  await call(page, "plane", 1);
  const at = [
    [0, 0],
    [20, 0],
    [35, 0],
  ] as const;
  expect(await colours(page, at)).toEqual([BLUE, RED, GREEN]);
  await call(page, "plane", 3);
  expect(await colours(page, at)).toEqual([RED, RED, GREEN]);
});

test("more boxes than the first buffer holds are all drawn, in one draw call for each order", async ({
  page,
}) => {
  await add(page, { at: [0, 100], looks: [{ w: 4, h: 4, color: GREEN }] });
  const forOneOrder = await buffers(page);
  await page.evaluate(() => {
    for (let i = 0; i < 300; i += 1) {
      const look = { w: 4, h: 4, color: "#00ff00", order: i % 2 } as const;
      window.boardLab?.add?.({ at: [(i % 30) * 6 - 87, Math.floor(i / 30) * 6], looks: [look] });
    }
  });
  await frames(page);
  const at = Array.from(
    { length: 300 },
    (_, i) => [(i % 30) * 6 - 87, Math.floor(i / 30) * 6] as const,
  );
  expect(new Set(await colours(page, at))).toEqual(new Set([GREEN]));
  // The buffers of the first box are gone: bigger ones took their place.
  expect(await buffers(page)).toBe(2 * forOneOrder);
  const draws = await page.evaluate(async () => {
    let count = 0;
    const proto = WebGL2RenderingContext.prototype;
    const draw = proto.drawElements;
    proto.drawElements = function counted(...args) {
      count += 1;
      draw.apply(this, args);
    };
    await new Promise((done) => requestAnimationFrame(done));
    count = 0;
    await new Promise((done) => requestAnimationFrame(done));
    return count;
  });
  expect(draws).toBe(2);
});

test("round draws the ellipse of the box", async ({ page }) => {
  await add(page, { looks: [{ w: 80, h: 40, color: GREEN, round: true }] });
  const at = [
    [0, 0],
    [37, 0],
    [0, 17],
    [36, 16],
    [-36, -16],
    [30, 15],
  ] as const;
  expect(await colours(page, at)).toEqual([GREEN, GREEN, GREEN, BACK, BACK, BACK]);
});

test("nothing is drawn while the scene of the actor sleeps, and it comes back", async ({
  page,
}) => {
  await add(page, { looks: [{ w: 40, h: 40, color: GREEN }] });
  await call(page, "push", "cave");
  expect(await colours(page, [[0, 0]])).toEqual([BACK]);
  await call(page, "back");
  expect(await colours(page, [[0, 0]])).toEqual([GREEN]);
});

test("nothing is drawn while an actor with no transform waits in its pool, and it comes back", async ({
  page,
}) => {
  const props = { at: null, looks: [{ w: 40, h: 40, color: GREEN }] } as const;
  const id = await call(page, "take", props);
  expect(await colours(page, [[0, 0]])).toEqual([GREEN]);
  await call(page, "release", id);
  expect(await colours(page, [[0, 0]])).toEqual([BACK]);
  await call(page, "take", props);
  expect(await colours(page, [[0, 0]])).toEqual([GREEN]);
});

test("an actor given back to its pool under a modal is not drawn, and is drawn again when it is taken", async ({
  page,
}) => {
  const props = { at: null, looks: [{ w: 40, h: 40, color: GREEN }] } as const;
  const id = await call(page, "take", props);
  await add(page, { at: [100, 0], looks: [{ w: 40, h: 40, color: BLUE }] });
  await call(page, "push", "menu");
  expect(
    await colours(page, [
      [0, 0],
      [100, 0],
    ]),
  ).toEqual([GREEN, BLUE]);
  await call(page, "release", id);
  expect(
    await colours(page, [
      [0, 0],
      [100, 0],
    ]),
  ).toEqual([BACK, BLUE]);
  await call(page, "retake", props);
  expect(await colours(page, [[0, 0]])).toEqual([GREEN]);
});

test("with no camera the boxes are drawn from (0, 0) at zoom 1, and a camera of the game takes over", async ({
  page,
}) => {
  await page.goto("http://127.0.0.1:4183/?bare");
  await page.waitForFunction(() => window.boardLab?.stop !== undefined);
  await add(page, { at: [100, 50], looks: [{ w: 40, h: 20, color: GREEN, order: 1 }] });
  // Far behind the actors, as deep as a camera of `@gwenjs/camera2d` sees.
  await call(page, "plane", 0, -900);
  const at = [
    [100, 50],
    [119, 59],
    [100, 62],
    [29, 29],
    [0, 50],
  ] as const;
  expect(await colours(page, at)).toEqual([GREEN, GREEN, BACK, RED, BACK]);
  await call(page, "look", 100);
  expect(await colours(page, at)).toEqual([BACK, BACK, BACK, BACK, GREEN]);
  await call(page, "look", null);
  expect(await colours(page, at)).toEqual([GREEN, GREEN, BACK, RED, BACK]);
});

test("each viewport with no camera is drawn from (0, 0), whatever the others have", async ({
  page,
}) => {
  await page.goto("http://127.0.0.1:4183/?bare");
  await page.waitForFunction(() => window.boardLab?.stop !== undefined);
  await call(page, "split");
  await add(page, { looks: [{ w: 40, h: 20, color: GREEN }] });
  const at = [
    [-320, 0],
    [320, 0],
    [338, 8],
    [0, 0],
    [320, 12],
  ] as const;
  expect(await colours(page, at)).toEqual([GREEN, GREEN, GREEN, BACK, BACK]);
  // A camera for the left one, 100 to the right: the right one still has none.
  await call(page, "look", 100);
  expect(await colours(page, [[-420, 0], ...at])).toEqual([GREEN, BACK, GREEN, GREEN, BACK, BACK]);
});

test("a small viewport with a camera stays in front of a full one that has none", async ({
  page,
}) => {
  await page.goto("http://127.0.0.1:4183/?bare");
  await page.waitForFunction(() => window.boardLab?.stop !== undefined);
  await add(page, { looks: [{ w: 40, h: 20, color: GREEN }] });
  await call(page, "minimap");
  // Its centre is at (512, -288) from the middle of the screen.
  const at = [
    [0, 0],
    [512, -288],
    [512, -270],
  ] as const;
  expect(await colours(page, at)).toEqual([GREEN, GREEN, BACK]);
});
