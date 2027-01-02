/**
 * An SVG file that says no size, drawn by `useImage` in a built game: it is whole, and it has one size in every
 * browser. The size is written by `pictureOf` of `@gwenjs/renderer-core` (gwenjs/gwen#2380).
 */
import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import type { ImageLook } from "@gwenjs/schema";
import { BACK, add, call } from "../support/board.js";
import { test } from "../support/display.js";
import { png } from "../support/png.js";
import type { Pixel } from "../support/png.js";
import { colours, extent } from "../support/screen.js";

/** Red and green over blue and yellow, a quarter each: a file of one colour hides a part that is enlarged. */
const COLOURS = { R: [255, 0, 0], G: [0, 255, 0], B: [0, 0, 255], Y: [255, 255, 0] } as const;
const svg = (root: string): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" ${root}>${Object.values(COLOURS)
    .map(
      ([r, g, b], i) =>
        `<rect x="${(i % 2) * 50}%" y="${i < 2 ? 0 : 50}%" width="50%" height="50%" fill="rgb(${r},${g},${b})"/>`,
    )
    .join("")}</svg>`;
const pixel = (x: number, y: number): Pixel => {
  const [r, g, b] = COLOURS[y < 10 ? (x < 20 ? "R" : "G") : x < 20 ? "B" : "Y"];
  return [r, g, b, 255];
};
/** A word, black on white, in a file that names its encoding. */
const word = (letters: string, encoding: string): string =>
  `<?xml version="1.0" encoding="${encoding}"?><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 40">` +
  `<rect width="64" height="40" fill="#fff"/><text x="4" y="32" font-size="32" font-family="sans-serif">${letters}</text></svg>`;
const FILES: Record<string, string | Buffer> = {
  "square.svg": svg('viewBox="0 0 32 32"'),
  "high.svg": svg('viewBox="0 0 20 40"'),
  "wide.svg": svg('viewBox="0 0 800 100"'),
  "percent.svg": svg('width="100%" height="100%" viewBox="0 0 32 32"'),
  "bare.svg": svg(""),
  "zero.svg": svg('width="0" height="20" viewBox="0 0 40 20"'),
  "sized.svg": svg('width="40" height="20" viewBox="0 0 40 20"'),
  "latin.svg": Buffer.from(word("été", "ISO-8859-1"), "latin1"),
  "utf.svg": word("été", "UTF-8"),
  "no-accent.svg": word("ete", "UTF-8"),
  "sheet.png": png(40, 20, pixel),
};
const art = (name: string) => ({ kind: "image", key: name, url: `/art/${name}` }) as const;
const SQUARE = art("square.svg");

/** One look, its box on the screen, and the colour of each cell of this box. */
interface Case {
  readonly look: ImageLook;
  readonly box: readonly [w: number, h: number];
  readonly cells?: readonly string[];
}
const WHOLE = ["RG", "BY"];
/** Four copies. */
const TILES = ["RGRG", "BYBY", "RGRG", "BYBY"];
/** The looks of the square file that every test of it draws. */
const LOOKS: Record<string, Case> = {
  "no w and no h": { look: { image: SQUARE }, box: [32, 32] },
  "w 40, h 40": { look: { image: SQUARE, w: 40, h: 40 }, box: [40, 40] },
  "stretched to 80 by 40": { look: { image: SQUARE, w: 80, h: 40 }, box: [80, 40] },
  repeat: {
    look: { image: SQUARE, w: 64, h: 64, repeat: [32, 32] },
    box: [64, 64],
    cells: TILES,
  },
  "the frame of a quarter": {
    look: { image: SQUARE, frame: [0, 0, 16, 16] },
    box: [16, 16],
    cells: ["R"],
  },
  "the frame of a quarter, repeat": {
    look: { image: SQUARE, w: 64, h: 64, frame: [0, 0, 16, 16], repeat: [32, 32] },
    box: [64, 64],
    cells: ["RR", "RR"],
  },
  "a frame of the middle": { look: { image: SQUARE, frame: [8, 8, 16, 16] }, box: [16, 16] },
  "a frame of the middle, repeat": {
    look: { image: SQUARE, w: 64, h: 64, frame: [8, 8, 16, 16], repeat: [32, 32] },
    box: [64, 64],
    cells: TILES,
  },
};
/** The same looks, each one with this change. */
function looksWith(change: Partial<ImageLook>): Record<string, Case> {
  const changed: Record<string, Case> = {};
  for (const [name, one] of Object.entries(LOOKS))
    changed[name] = { ...one, look: { ...one.look, ...change } };
  return changed;
}

let asked: string[] = [];
let problems: string[] = [];

/** Open the board, with the files of this test on the server. */
async function start(page: Page): Promise<void> {
  asked = [];
  problems = [];
  page.on("pageerror", (error) => problems.push(error.message));
  await page.route("**/art/*", async (route) => {
    const name = route.request().url().split("/").at(-1) ?? "";
    asked.push(name);
    await route.fulfill({
      contentType: name.endsWith(".svg") ? "image/svg+xml" : "image/png",
      headers: { "access-control-allow-origin": "*" },
      body: FILES[name] ?? "",
    });
  });
  await page.goto("http://127.0.0.1:4183/");
  await page.waitForFunction(() => window.boardLab?.stop !== undefined);
}

/** The letter of `colour`, a colour of the file times `tint`. A browser may round it. */
function letter(colour: string, tint: readonly number[]): string {
  const values = [1, 3, 5].map((at) => Number.parseInt(colour.slice(at, at + 2), 16));
  const found = Object.entries(COLOURS).find(([, channels]) =>
    channels.every((one, i) => Math.abs((values[i] ?? 0) - (one * (tint[i] ?? 0)) / 255) <= 2),
  );
  return found?.[0] ?? "?";
}

/**
 * Draw each look alone, at the middle of the screen. What is not its box, or a cell with another colour near one of
 * its corners, is in the message, for all the looks at once.
 */
async function expectDrawn(
  page: Page,
  cases: Record<string, Case>,
  { density = 1, tint = [255, 255, 255] } = {},
): Promise<void> {
  const [found, wanted]: [Record<string, unknown>, Record<string, unknown>] = [{}, {}];
  for (const [name, { look, box, cells = WHOLE }] of Object.entries(cases)) {
    const [w, h] = box;
    wanted[name] = { box: [-w / 2, -h / 2, w, h], cells };
    expect(await call(page, "preload", look.image.url), name).toBeUndefined();
    const id = await add(page, { images: [look] });
    const [across, down] = [w / (cells[0]?.length ?? 1), h / cells.length];
    const points = cells.flatMap((row, y) =>
      Array.from(row).flatMap((_, x) => {
        const [left, top] = [x * across - w / 2, y * down - h / 2];
        // Two pixels from the sides of the cell: a browser may smooth the sides of an enlarged picture.
        return [
          [left + 2, top + 2],
          [left + across - 3, top + 2],
          [left + 2, top + down - 3],
          [left + across - 3, top + down - 3],
        ] as const;
      }),
    );
    const letters = (
      await colours(
        page,
        points.map(([x, y]) => [x * density, y * density] as const),
      )
    ).map((one) => letter(one, tint));
    const columns = cells[0]?.length ?? 1;
    found[name] = {
      box: (await extent(page, BACK)).map((side) => side / density),
      cells: cells.map((row, y) =>
        Array.from(row)
          .map((_, x) => {
            const at = (y * columns + x) * 4;
            const four = new Set(letters.slice(at, at + 4));
            return four.size === 1 ? letters[at] : "?";
          })
          .join(""),
      ),
    };
    await call(page, "remove", id);
  }
  expect(found).toEqual(wanted);
}

test.afterEach(() => expect(problems).toEqual([]));

test("an SVG with a viewBox and no size is drawn whole, with the size of its viewBox", async ({
  page,
}) => {
  await start(page);
  await expectDrawn(page, LOOKS);
});

test("an SVG with a high or a wide viewBox, with sides in %, or with nothing, has one size", async ({
  page,
}) => {
  await start(page);
  await expectDrawn(page, {
    high: { look: { image: art("high.svg") }, box: [20, 40] },
    wide: { look: { image: art("wide.svg") }, box: [800, 100] },
    "100%": { look: { image: art("percent.svg") }, box: [32, 32] },
    "no size and no viewBox": { look: { image: art("bare.svg") }, box: [300, 150] },
  });
});

test("an SVG with no size takes a tint", async ({ page }) => {
  await start(page);
  await expectDrawn(page, looksWith({ tint: "#8080ff" }), { tint: [128, 128, 255] });
});

test("an SVG with no size is drawn whole on a screen of density 2", async ({ browser }) => {
  // Each look fits in 80 by 64: a small view, as each look takes two screenshots.
  const page = await browser.newPage({
    deviceScaleFactor: 2,
    viewport: { width: 400, height: 200 },
  });
  try {
    await start(page);
    await expectDrawn(page, LOOKS, { density: 2 });
  } finally {
    await page.close();
  }
});

test("an SVG with no size of another origin is drawn whole when its server allows it", async ({
  page,
}) => {
  await start(page);
  const image = { ...SQUARE, url: "http://cdn.test/art/square.svg" };
  await expectDrawn(page, looksWith({ image }));
});

test("an SVG with no size, in ISO-8859-1, is drawn as the same file in UTF-8, or refused by Chromium", async ({
  page,
  browserName,
}) => {
  await start(page);
  const points = Array.from(
    { length: 64 * 40 },
    (_, i) => [(i % 64) - 32, Math.floor(i / 64) - 20] as const,
  );
  const draw = async (name: string): Promise<string[]> => {
    expect(await call(page, "preload", `/art/${name}`), name).toBeUndefined();
    const id = await add(page, { images: [{ image: art(name) }] });
    expect(await extent(page, BACK), name).toEqual([-32, -20, 64, 40]);
    const drawn = await colours(page, points);
    await call(page, "remove", id);
    return drawn;
  };
  const wanted = await draw("utf.svg");
  /** How many pixels of a file are not those of the file in UTF-8. */
  const others = async (name: string) =>
    (await draw(name)).filter((colour, i) => colour !== wanted[i]).length;
  // The accents are on the screen: without them, the picture is another one.
  expect(await others("no-accent.svg")).toBeGreaterThan(0);
  if (browserName === "chromium") {
    // Chromium 153 does not load this file in an `<img>`, with a size or not, even in a page without GWEN.
    expect(await call(page, "preload", "/art/latin.svg")).toBe("RENDERER:IMAGE_LOAD_FAILED");
  } else {
    expect(await others("latin.svg")).toBe(0);
  }
});

test("an SVG with a side of 0 is refused, and its look is one error", async ({ page }) => {
  await start(page);
  expect(await call(page, "preload", "/art/zero.svg")).toBe("RENDERER:IMAGE_LOAD_FAILED");
  await add(page, { images: [{ image: art("zero.svg") }] });
  await expect
    .poll(() => call(page, "errors"))
    .toEqual(["RENDERER:IMAGE_LOAD_FAILED /art/zero.svg"]);
  const [reason] = await call(page, "reasons");
  expect(reason).toContain('The picture "/art/zero.svg" cannot be loaded: its size is 0.');
  expect(await extent(page, BACK)).toEqual([]);
});

test("a PNG and an SVG with a size are drawn as they are, after one request", async ({ page }) => {
  await start(page);
  for (const name of ["sheet.png", "sized.svg"]) {
    const image = art(name);
    await expectDrawn(page, {
      [name]: { look: { image }, box: [40, 20] },
      [`${name}, twice as large`]: { look: { image, w: 80, h: 40 }, box: [80, 40] },
      [`${name}, repeat`]: {
        look: { image, w: 80, h: 40, repeat: [40, 20] },
        box: [80, 40],
        cells: TILES,
      },
      [`${name}, a frame of the middle`]: {
        look: { image, frame: [10, 5, 20, 10] },
        box: [20, 10],
      },
    });
  }
  expect(asked).toEqual(["sheet.png", "sized.svg"]);
});
