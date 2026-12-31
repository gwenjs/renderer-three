/** The box of the canvas in the page of a developer, whatever the CSS of that page. Real builds, real Chromium. */
import path from "node:path";
import { chromium, expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { BACK, add, call } from "../support/board.js";
import { colours, frames, scrollBar } from "../support/screen.js";

const GARAGE = "http://127.0.0.1:4180/";
const BOARD = "http://127.0.0.1:4183/";
const EMBEDDED = "http://127.0.0.1:4185/";
/** The canvas of the game that the test reads: a game in an element has the one of its page behind it. */
const CANVAS = "body:not(:has(#game)) > canvas, #game > canvas";
/** The clear colour of the garage. Without the game, the page is white. */
const GAME = "#000000";
const GREEN = "#00ff00";

/** Open a game in a page with this CSS and no other rule. */
async function openWith(page: Page, url: string, css: string, before = ""): Promise<void> {
  // A page that starts its own engine serves the WASM: here, the one of the package.
  const wasm = path.resolve(import.meta.dirname, "../../node_modules/@gwenjs/core/wasm/light");
  await page.route("**/wasm/light/*", (route) =>
    route.fulfill({
      path: path.join(wasm, path.basename(new URL(route.request().url()).pathname)),
    }),
  );
  await page.route(url, async (route) => {
    const response = await route.fetch();
    const html = (await response.text()).replace(/<style>[^]*<\/style>/, "");
    const style = css === "" ? "" : `<style>${css}</style>`;
    const body = html.replace("</head>", `${style}</head>`).replace("<body>", `<body>${before}`);
    await route.fulfill({ response, body });
  });
  await page.goto(url);
  await page.locator(CANVAS).waitFor({ state: "attached" });
  await frames(page, 5);
}

/** Open the game in `#game`: `own` is the size of a game that does not take the one of its element. */
const openEmbedded = (page: Page, css: string, own = ""): Promise<void> =>
  openWith(page, `${EMBEDDED}${own}`, `body { margin: 0 } #game { z-index: 1 } ${css}`);

/** The left, the top, the width and the height of the canvas in the page, in CSS pixels. */
const box = (page: Page): Promise<number[]> =>
  page.locator(CANVAS).evaluate((canvas) => {
    const { x, y, width, height } = canvas.getBoundingClientRect();
    return [x, y, width, height].map((side) => Math.round(side * 10) / 10);
  });

/** Give `#game` this CSS, then read the width and the height of the canvas. */
async function give(page: Page, css: Partial<Record<"display" | "width" | "height", string>>) {
  await page.locator("#game").evaluate((game, rules) => Object.assign(game.style, rules), css);
  await frames(page, 5);
  return (await box(page)).slice(2);
}

let problems: string[] = [];
test.beforeEach(({ page }) => {
  problems = [];
  page.on("pageerror", (error) => problems.push(error.message));
});
test.afterEach(() => expect(problems).toEqual([]));

for (const [name, css, seen] of [
  ["no CSS at all", "", [8, 8, 1264, 704]],
  ["a `body` with no height", "body { margin: 0 }", [0, 0, 1280, 720]],
] as const) {
  test(`${name}: the game is seen, with the height that gwen gives`, async ({ page }) => {
    await openWith(page, GARAGE, css);
    expect(await box(page)).toEqual(seen);
    const corners = [
      [-620, -340],
      [620, -340],
      [-620, 340],
      [620, 340],
    ] as const;
    expect(await colours(page, corners)).toEqual([GAME, GAME, GAME, GAME]);
  });
}

for (const [name, css, before] of [
  ["a text", "body { margin: 0 }", '<div style="height: 18px">hello</div>'],
  ["a padding", "body { margin: 0; padding: 16px }", ""],
] as const) {
  test(`a \`body\` with ${name} and no height: the canvas has the height that gwen gives`, async ({
    page,
  }) => {
    await openWith(page, GARAGE, css, before);
    expect(await box(page)).toEqual([0, 0, 1280, 720]);
  });
}

test("a `body` with no height: the size of gwen wins over a smaller `min-height` that the page puts on `canvas`", async ({
  page,
}) => {
  await openWith(page, GARAGE, "body { margin: 0 } canvas { min-height: 300px }");
  expect(await box(page)).toEqual([0, 0, 1280, 720]);
});

test("a `body` with no height: the canvas follows a window that shrinks then grows", async ({
  page,
}) => {
  await openWith(page, GARAGE, "body { margin: 0 }");
  for (const [width, height] of [
    [500, 300],
    [900, 600],
  ] as const) {
    await page.setViewportSize({ width, height });
    await frames(page, 5);
    expect(await box(page)).toEqual([0, 0, width, height]);
  }
});

test("a `body` with no height: two views side by side cover the whole canvas", async ({ page }) => {
  await openWith(page, BOARD, "body { margin: 0 }");
  await add(page, { looks: [{ w: 10, h: 10, color: "#ff0000" }] });
  await call(page, "split");
  expect(await box(page)).toEqual([0, 0, 1280, 720]);
  const points = [-638, -2, 2, 638].flatMap((x) => [[x, -358] as const, [x, 358] as const]);
  expect(await colours(page, points)).toEqual(points.map(() => BACK));
});

// One page of each family that showed the game before: the same box as with `100%`.
for (const [name, css, before, seen] of [
  ["the full window", "html, body { height: 100%; margin: 0 }", "", [0, 0, 1280, 720]],
  [
    "a `body` with a margin and its own height",
    "html { height: 100% } body { margin: 40px; height: calc(100% - 80px) }",
    "",
    [40, 40, 1200, 640],
  ],
  ["a `min-height`", "body { margin: 0; min-height: 100vh }", "", [0, 0, 1280, 720]],
] as const) {
  test(`the box does not change: ${name}`, async ({ page }) => {
    await openWith(page, GARAGE, css, before);
    expect(await box(page)).toEqual(seen);
  });
}

const PART = "#game { left: 41px; top: 21px; width: 200px; height: 150px }";
for (const [name, css, own, seen] of [
  [
    "an element with a border and a padding",
    "#game { border: 3px solid; padding: 7px }",
    "",
    [44, 24, 214, 164],
  ],
  ["a margin that the page puts on `canvas`", "canvas { margin: 10px }", "", [51, 31, 200, 150]],
  [
    "a `max-width` that the page puts on `canvas`",
    "canvas { max-width: 100px }",
    "",
    [41, 21, 100, 150],
  ],
  ["a game larger than its element", "", "?640x360", [41, 21, 200, 150]],
  ["a game smaller than its element", "", "?160x90", [41, 21, 200, 150]],
] as const) {
  test(`the box does not change: ${name}`, async ({ page }) => {
    await openEmbedded(page, `${PART} ${css}`, own);
    expect(await box(page)).toEqual(seen);
  });
}

test("an element that grows then shrinks: the canvas follows it", async ({ page }) => {
  await openEmbedded(page, PART);
  expect(await give(page, { width: "260px", height: "190px" })).toEqual([260, 190]);
  expect(await give(page, { width: "120px", height: "80px" })).toEqual([120, 80]);
});

test("a game with the size of its element, hidden, shown, at 0 then at 90: the canvas follows it", async ({
  page,
}) => {
  await openEmbedded(page, "#game { display: none; width: 320px; height: 180px }");
  expect(await give(page, {})).toEqual([0, 0]);
  expect(await give(page, { display: "block" })).toEqual([320, 180]);
  expect(await give(page, { height: "0px" })).toEqual([320, 0]);
  expect(await give(page, { height: "90px" })).toEqual([320, 90]);
});

test("a game with its own size, hidden then shown: the canvas fills the element", async ({
  page,
}) => {
  await openEmbedded(page, "#game { display: none; width: 320px; height: 180px }", "?640x360");
  expect(await give(page, {})).toEqual([0, 0]);
  expect(await give(page, { display: "block" })).toEqual([320, 180]);
  expect(
    await colours(page, [
      [-630, -350],
      [-330, -190],
    ]),
  ).toEqual([GREEN, GREEN]);
  expect(await give(page, { display: "none" })).toEqual([0, 0]);
  expect(await give(page, { display: "block" })).toEqual([320, 180]);
  // The page stretches the picture: its number of pixels is the one of the game.
  const own = await page
    .locator(CANVAS)
    .evaluate((canvas: HTMLCanvasElement) => [canvas.width, canvas.height]);
  expect(own).toEqual([640, 360]);
});

test("a game with its own size, in an element of 0, 180, 0 then 90: the canvas takes the height that is there", async ({
  page,
}) => {
  await openEmbedded(page, "#game { width: 320px; height: 0 }", "?640x360");
  expect(await give(page, {})).toEqual([320, 360]);
  expect(await give(page, { height: "180px" })).toEqual([320, 180]);
  expect(await give(page, { height: "0px" })).toEqual([320, 360]);
  expect(await give(page, { height: "90px" })).toEqual([320, 90]);
});

test("a size that gwen gives later replaces the first one, in an element of 0", async ({
  page,
}) => {
  await openEmbedded(page, "#game { width: 0; height: 0 }", "?640x360");
  expect(await give(page, {})).toEqual([640, 360]);
  await page.evaluate(() => window.giveSize?.(800, 450));
  expect(await give(page, {})).toEqual([800, 450]);
  expect(await give(page, { width: "320px", height: "180px" })).toEqual([320, 180]);
});

/** Run `play` in a browser at this density, with the scroll bars of a desktop. */
async function onScreen(density: number, play: (page: Page) => Promise<void>): Promise<void> {
  const browser = await chromium.launch({
    args: [
      `--force-device-scale-factor=${density}`,
      "--use-angle=swiftshader",
      "--enable-unsafe-swiftshader",
    ],
    ignoreDefaultArgs: ["--hide-scrollbars"],
  });
  try {
    const page = await browser.newPage({ viewport: null });
    await play(page);
    expect(await page.evaluate(() => devicePixelRatio)).toBe(density);
  } finally {
    await browser.close();
  }
}

test("at a density of 1.25, an element that changes its size gets no scroll bar", async () => {
  await onScreen(1.25, async (page) => {
    await openEmbedded(page, "#game { overflow: auto }");
    expect(await scrollBar(page), "a scroll bar takes a part of a box").toBeGreaterThan(0);
    for (const [width, height] of [
      [200.6, 150.6],
      [260, 190],
      [120, 80],
    ] as const) {
      expect(await give(page, { width: `${width}px`, height: `${height}px` })).toEqual([
        width,
        height,
      ]);
      const bars = await page
        .locator("#game")
        .evaluate((game: HTMLElement) => [
          game.offsetWidth - game.clientWidth,
          game.offsetHeight - game.clientHeight,
        ]);
      expect(bars).toEqual([0, 0]);
    }
  });
});

test("at a density of 1.25, the size can come from an element deeper than the canvas: the browser tells no error", async () => {
  await onScreen(1.25, async (page) => {
    await openEmbedded(page, "#game { width: 299px; height: 180px }", "?deep");
    const errors = await page.evaluateHandle(() => {
      const told: string[] = [];
      addEventListener("error", ({ message }) => told.push(message));
      return told;
    });
    const own = (): Promise<number> =>
      page.locator(CANVAS).evaluate((canvas: HTMLCanvasElement) => canvas.width);
    const before = await own();
    for (const width of [300, 301, 302, 303]) await give(page, { width: `${width}px` });
    expect(await own()).toBeGreaterThan(before);
    expect(await errors.jsonValue()).toEqual([]);
  });
});

for (const [density, near, further] of [
  [1, [201, 151], 2],
  [3, [602, 452], 1],
] as const) {
  test(`at a density of ${density}, a game with its own size takes the pixels of an element that has nearly that size, and keeps its own in another one`, async () => {
    await onScreen(density, async (page) => {
      await openEmbedded(
        page,
        "#game { position: absolute; left: 0; top: 0; width: 200px; height: 150px }",
        "?200x150",
      );
      const own = [200 * density, 150 * density];
      const seen: number[][] = [];
      for (const more of [0, 0.5, further, 60]) {
        await give(page, { width: `${200 + more}px`, height: `${150 + more}px` });
        seen.push(
          await page
            .locator(CANVAS)
            .evaluate((canvas: HTMLCanvasElement) => [canvas.width, canvas.height]),
        );
      }
      expect(seen).toEqual([own, near, own, own]);
    });
  });
}
