/** An SVG drawn by `useImage` larger than its file, or on a dense screen, is as sharp as the file (#81). */
import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import type { ImageLook } from "@gwenjs/schema";
import type { PieceProps } from "../../fixtures/app-2d-boxes/src/plugins/lab.js";
import { add, call } from "../support/board.js";
import { test } from "../support/display.js";
import { png } from "../support/png.js";
import { crash, frames, lose } from "../support/screen.js";
import { textures, watchTextures } from "../support/textures.js";

/** Two parts side by side: shapes on white, then one red square. Each one is 20 by 20. */
const drawing = (w: number, h: number): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 40 20" preserveAspectRatio="none">` +
  `<rect width="20" height="20" fill="#fff"/><path d="M0 0h10v10H0zM12 2h6v1h-6z"/><circle cx="10" cy="15" r="4" fill="#00f"/>` +
  `<rect x="20" width="20" height="20" fill="#f00"/></svg>`;

/** Rows of one pixel, black then white. */
const rows = (w: number, h: number): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="#fff"/>` +
  Array.from({ length: h / 2 }, (_, i) => `<path d="M0 ${i * 2}h${w}v1H0z"/>`).join("") +
  `</svg>`;

const art = (name: string) => ({ kind: "image", key: name, url: `/art/${name}` }) as const;
/** `40x20.svg` is a file of this size. Its number, if it has one, makes it another file: `40x20-3.svg`. */
const SVG = art("40x20.svg");

test.use({ viewport: { width: 480, height: 320 } });

async function start(page: Page): Promise<void> {
  await watchTextures(page);
  await page.route("**/art/*", (route) => {
    const name = route.request().url().split("/").at(-1) ?? "";
    const [, w = "1", h = "1"] = /^(\d+)x(\d+)/.exec(name) ?? [];
    const file = name.includes("rows") ? rows : drawing;
    return name.includes(".svg")
      ? route.fulfill({ contentType: "image/svg+xml", body: file(Number(w), Number(h)) })
      : route.fulfill({
          contentType: "image/png",
          body: png(Number(w), Number(h), (x, y) => [x * 6, y * 12, 0, 255]),
        });
  });
  await page.goto("http://127.0.0.1:4183/");
  await page.waitForFunction(() => window.boardLab?.stop !== undefined);
}

const draw = async (page: Page, look: ImageLook, props: Partial<PieceProps> = {}) => {
  await call(page, "preload", look.image.url);
  return add(page, { images: [look], ...props });
};

const widths = async (page: Page): Promise<number[]> => (await textures(page)).map(({ w }) => w);

/** One copy of a part of the file, drawn by the browser alone on a canvas: `scale` pixels for one of the file. */
interface Wanted {
  readonly url?: string;
  readonly scale: number;
  readonly part?: readonly [x: number, y: number, w: number, h: number];
  readonly across?: number;
  readonly at?: readonly [x: number, y: number];
}

/** How many pixels of the screen are not those of the file, out of all the pixels of its place. */
async function wrong(
  page: Page,
  { url = SVG.url, scale, part = [0, 0, 40, 20], across = 1, at = [0, 0] }: Wanted,
): Promise<number> {
  const shot = (await page.screenshot()).toString("base64");
  return page.evaluate(
    async ({ data, url, scale, part: [x, y, w, h], across, at }) => {
      const load = async (src: string): Promise<HTMLImageElement> => {
        const image = new Image();
        image.src = src;
        await image.decode();
        return image;
      };
      const [screen, file] = [await load(`data:image/png;base64,${data}`), await load(url)];
      const board = (width: number, height: number): OffscreenCanvasRenderingContext2D => {
        const context = new OffscreenCanvas(width, height).getContext("2d");
        if (context === null) throw new Error("no 2D context");
        return context;
      };
      const whole = board(file.naturalWidth * scale, file.naturalHeight * scale);
      whole.drawImage(file, 0, 0, whole.canvas.width, whole.canvas.height);
      const [cw, ch] = [w * scale, h * scale];
      const wanted = board(cw * across, ch);
      for (let i = 0; i < across; i += 1)
        wanted.drawImage(whole.canvas, x * scale, y * scale, cw, ch, i * cw, 0, cw, ch);
      const seen = board(cw * across, ch);
      const left = screen.naturalWidth / 2 + at[0] * devicePixelRatio - (cw * across) / 2;
      const top = screen.naturalHeight / 2 + at[1] * devicePixelRatio - ch / 2;
      seen.drawImage(screen, -left, -top);
      const a = wanted.getImageData(0, 0, cw * across, ch).data;
      const b = seen.getImageData(0, 0, cw * across, ch).data;
      let bad = 0;
      for (let i = 0; i < a.length; i += 4) {
        if ([0, 1, 2].some((c) => Math.abs((a[i + c] ?? 0) - (b[i + c] ?? 0)) > 32)) bad += 1;
      }
      return bad;
    },
    { data: shot, url, scale, part, across, at },
  );
}

/** How many pixels of the screen take something of the red part. */
async function reds(page: Page): Promise<number> {
  const shot = (await page.screenshot()).toString("base64");
  return page.evaluate(async (data) => {
    const image = new Image();
    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    const context = new OffscreenCanvas(image.width, image.height).getContext("2d");
    context?.drawImage(image, 0, 0);
    const pixels = context?.getImageData(0, 0, image.width, image.height).data ?? [];
    let count = 0;
    for (let i = 0; i < pixels.length; i += 4)
      if ((pixels[i] ?? 0) > (pixels[i + 1] ?? 0) + 24) count += 1;
    return count;
  }, shot);
}

for (const density of [1, 2]) {
  test.describe(`density ${density}`, () => {
    test.use({ deviceScaleFactor: density });

    test("an SVG is as sharp as its file at 1, 2 and 4 times its size, by its look, its actor or the zoom", async ({
      page,
    }) => {
      await start(page);
      const found: Record<string, number> = {};
      for (const times of [1, 2, 4]) {
        const scale = times * density;
        const ways = {
          look: [{ image: SVG, w: 40 * times, h: 20 * times }, {}, 1],
          actor: [{ image: SVG }, { scale: [times, times] }, 1],
          zoom: [{ image: SVG }, {}, times],
        } as const;
        for (const [way, [look, props, zoom]] of Object.entries(ways)) {
          await call(page, "look", 0, zoom);
          const id = await draw(page, look, props);
          found[`${way} ${times}`] = await wrong(page, { scale });
          await call(page, "remove", id);
        }
      }
      // WebKit gives a texture 4 other pixels of the file than a canvas, at its own size too.
      expect(Object.entries(found).filter(([, count]) => count > 4)).toEqual([]);
    });

    test("a part and the copies of a part are as sharp as the file, and show nothing of the part beside", async ({
      page,
    }) => {
      await start(page);
      const part = [0, 0, 20, 20] as const;
      await draw(page, { image: SVG, frame: part, w: 80, h: 80 });
      expect(await wrong(page, { scale: 4 * density, part }), "a part").toBe(0);
      const look = { image: SVG, frame: part, repeat: [40, 40], w: 160, h: 40 } as const;
      await draw(page, look, { at: [0, 100] });
      const copies = { scale: 2 * density, part, across: 4, at: [0, 100] } as const;
      expect(await wrong(page, copies), "its copies").toBe(0);
      // Between two steps, and turned: no pixel of the red part.
      await draw(page, { image: SVG, frame: part, w: 54, h: 54 }, { at: [-180, 0], turn: 0.3 });
      await draw(page, { image: SVG, frame: part, w: 13, h: 13 }, { at: [180, 0], turn: 0.3 });
      expect(await reds(page)).toBe(0);
    });
  });
}

test("a small look does not change when a large one of the same file comes beside it", async ({
  page,
}) => {
  await start(page);
  await draw(page, { image: SVG }, { at: [0, 120] });
  const clip = { x: 220, y: 270, width: 40, height: 20 };
  const alone = await page.screenshot({ clip });
  await draw(page, { image: SVG, w: 320, h: 160 });
  expect((await textures(page)).map(({ w, levels }) => [w, levels])).toEqual([[320, 4]]);
  expect(await wrong(page, { scale: 8 })).toBe(0);
  expect((await page.screenshot({ clip })).equals(alone)).toBe(true);
});

test("the texture grows when the screen asks for it, up to 1024 pixels, and a larger file keeps its size", async ({
  page,
}) => {
  await start(page);
  const sizes = async (): Promise<string[]> =>
    (await textures(page)).map(({ w, h, levels }) => `${w}x${h} ${levels}`);
  const id = await draw(page, { image: SVG });
  expect(await sizes()).toEqual(["40x20 1"]);
  await call(page, "look", 0, 1.5);
  // The camera moves at the next step of the game, which can take more pictures than `call` waits for.
  await expect.poll(sizes, "zoom 1.5").toEqual(["80x40 2"]);
  await call(page, "look", 0, 1);
  await frames(page, 6);
  expect(await sizes(), "it never gets smaller").toEqual(["80x40 2"]);
  await call(page, "look", 0, 500);
  await expect.poll(sizes, "zoom 500").toEqual(["640x320 5"]);
  await call(page, "remove", id);
  await call(page, "look", 0, 1);
  await draw(page, { image: art("2000x1000.svg"), w: 4000, h: 2000 });
  await draw(page, { image: art("600x300.svg"), w: 4000, h: 2000 });
  expect((await sizes()).filter((size) => /^(2000|600)/.test(size)).sort()).toEqual([
    "2000x1000 1",
    "600x300 1",
  ]);
});

test("an SVG out of the view does not grow, and grows when it comes in", async ({ page }) => {
  await start(page);
  await draw(page, { image: SVG, w: 320, h: 160 }, { at: [500, 0] });
  expect(await widths(page)).not.toContain(320);
  await call(page, "look", 500);
  await expect.poll(() => widths(page)).toEqual([320]);
});

test("of two views, the one that shows the SVG larger says how large its texture is", async ({
  page,
}) => {
  await start(page);
  await draw(page, { image: SVG });
  await call(page, "minimap", 4);
  await expect.poll(() => widths(page)).toEqual([160]);
  // 4 in WebKit, as above.
  expect(await wrong(page, { scale: 1 })).toBeLessThanOrEqual(4);
});

/** Draws a look of a new file, and says how wide its texture gets. Nothing: it does not grow. */
function growing(page: Page) {
  let file = 0;
  return async (
    look: Omit<ImageLook, "image">,
    props: Partial<PieceProps> = {},
    size = "40x20",
  ): Promise<number[]> => {
    file += 1;
    const before = (await widths(page)).length;
    const id = await draw(page, { ...look, image: art(`${size}-${file}.svg`) }, props);
    await frames(page, 3);
    const sizes = (await widths(page)).slice(before);
    await call(page, "remove", id);
    return sizes.filter((w) => w > Number.parseInt(size, 10));
  };
}

test("an SVG stretched in one direction, turned, or seen with a perspective grows as the screen asks", async ({
  page,
}) => {
  await start(page);
  const grown = growing(page);
  expect(await grown({ w: 40, h: 80 }), "4 times its height").toEqual([160]);
  expect(await grown({ w: 80, h: 20 }), "twice its width").toEqual([80]);
  expect(await grown({ w: 80, h: 40 }, { turn: 0.7 }), "turned").toEqual([80]);
  await call(page, "far", 320);
  expect(await grown({}), "one unit is one pixel").toEqual([]);
  await call(page, "far", 80);
  expect(await grown({}), "one unit is four pixels").toEqual([160]);
});

test("an SVG in front of a camera that leans grows as its near side asks, with a side behind the camera too", async ({
  page,
}) => {
  await start(page);
  const grown = growing(page);
  for (const lean of [1, -1]) {
    await call(page, "far", 320, lean);
    expect(await grown({}, {}, "40x200"), `near side, lean ${lean}`).toEqual([80]);
    const corner = { turn: Math.PI / 4 };
    expect(await grown({}, corner, "200x200"), `near corner, lean ${lean}`).toEqual([400]);
    const turned = { turn: Math.PI / 2 };
    expect(await grown({}, turned, "200x40"), `near side, turned, lean ${lean}`).toEqual([400]);
    const wide = { w: 400, h: 2000 };
    expect(await grown(wide, {}, "40x200"), `a side behind, lean ${lean}`).toEqual([160]);
  }
  await call(page, "far", -320);
  expect(await grown({ w: 4000, h: 4000 }), "the camera turns its back").toEqual([]);
});

test("an SVG stretched in one direction and shrunk in the other skips none of its rows", async ({
  page,
}) => {
  await start(page);
  // Each pixel of the screen takes five rows of the file: none is black, and none is white.
  await draw(page, { image: art("64x64-rows.svg"), w: 128, h: 12 });
  expect(await widths(page)).toEqual([128]);
  const clip = { x: 178, y: 155, width: 124, height: 10 };
  const shot = (await page.screenshot({ clip })).toString("base64");
  const greys = await page.evaluate(async (data) => {
    const image = new Image();
    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    const context = new OffscreenCanvas(image.width, image.height).getContext("2d");
    context?.drawImage(image, 0, 0);
    const pixels = context?.getImageData(0, 0, image.width, image.height).data ?? [];
    return [...new Set(Array.from(pixels).filter((_, i) => i % 4 === 0))].sort((a, b) => a - b);
  }, shot);
  expect(greys.length).toBeGreaterThan(0);
  expect(greys.filter((grey) => grey < 90 || grey > 165)).toEqual([]);
});

test("a look that takes another file gives back the memory of the first one", async ({ page }) => {
  await start(page);
  const id = await draw(page, { image: SVG, w: 320, h: 160 });
  expect(await widths(page)).toEqual([320]);
  await call(page, "preload", "/art/40x20.png");
  await call(page, "changeImage", id, 0, { image: art("40x20.png") });
  await expect.poll(() => widths(page)).toEqual([40]);
});

test("a look that goes from one SVG to another and back stays sharp, and makes no new texture", async ({
  page,
}) => {
  await start(page);
  const files = [SVG, art("40x20-2.svg")];
  for (const { url } of files) await call(page, "preload", url);
  const id = await draw(page, { image: SVG, w: 320, h: 160 });
  const turn = async (image: ImageLook["image"]): Promise<number> => {
    await call(page, "changeImage", id, 0, { image });
    await frames(page, 2);
    return wrong(page, { scale: 8 });
  };
  for (const image of files) await turn(image);
  const made = () => page.evaluate(() => window.textures?.made.length);
  const before = await made();
  for (const image of [...files, ...files, SVG]) expect(await turn(image)).toBe(0);
  expect(await made()).toBe(before);
  // The file that is left leaves the card. The one that is drawn stays, although it was left before too.
  await expect.poll(() => widths(page)).toEqual([320]);
  await frames(page, 3);
  expect(await made()).toBe(before);
});

test("after a lost context, an SVG that grew is as sharp as before", async ({ page }) => {
  await start(page);
  await draw(page, { image: SVG, w: 320, h: 160 });
  expect(await wrong(page, { scale: 8 })).toBe(0);
  await lose(page);
  expect(await wrong(page, { scale: 8 })).toBe(0);
});

test("after the graphics process of Chromium dies, an SVG that grew is as sharp as before", async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== "chromium", "no other browser lets a page kill this process");
  await start(page);
  await draw(page, { image: SVG, w: 320, h: 160 });
  // This one grows once: three.js asks first for the level that was drawn last.
  await draw(page, { image: art("40x20-2.svg"), w: 80, h: 40 }, { at: [0, 120] });
  const check = async (moment: string): Promise<void> => {
    expect(await wrong(page, { scale: 8 }), `${moment}, 8 times`).toBe(0);
    expect(await wrong(page, { scale: 2, at: [0, 120] }), `${moment}, twice`).toBe(0);
  };
  await check("before");
  await crash(page);
  await check("after");
});

test("of ten files that grow together, one grows in each picture of the game", async ({ page }) => {
  await start(page);
  const files = Array.from({ length: 10 }, (_, i) => art(`40x20-${i}.svg`));
  for (const image of files) await draw(page, { image }, { at: [0, 0] });
  await call(page, "look", 0, 4);
  await frames(page, 12);
  const grown = await page.evaluate(() => window.textures?.made.filter(({ w }) => w === 160) ?? []);
  expect(grown).toHaveLength(10);
  expect(new Set(grown.map(({ frame }) => frame)).size).toBe(10);
});

test("a part of an SVG that the card shrinks shows nothing of the part beside", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const proto = WebGL2RenderingContext.prototype;
    const { getParameter } = proto;
    proto.getParameter = function limit(name) {
      return name === proto.MAX_TEXTURE_SIZE ? 150 : getParameter.call(this, name);
    };
  });
  await start(page);
  const image = art("600x300.svg");
  await draw(page, { image, frame: [0, 0, 300, 300], w: 100, h: 100 }, { at: [-100, 0] });
  await draw(page, { image, frame: [0, 0, 300, 300], w: 200, h: 200 }, { at: [100, 0] });
  expect((await textures(page)).map(({ w, h }) => [w, h])).toEqual([[150, 75]]);
  expect(await reds(page)).toBe(0);
});

test("all the SVG of a game take at most 64 MiB, and a file that no look draws leaves its place at once", async ({
  page,
}) => {
  await start(page);
  const ids: number[] = [];
  for (let i = 0; i < 14; i += 1)
    ids.push(await draw(page, { image: art(`64x64-${i}.svg`), w: 1024, h: 1024 }));
  await frames(page, 20);
  const bytes = async (): Promise<number> =>
    (await textures(page)).reduce((sum, { w, h, levels }) => {
      for (let i = 0; i < levels; i += 1) sum += (w >> i) * (h >> i) * 4;
      return sum;
    }, 0);
  const all = await bytes();
  expect(all).toBeLessThanOrEqual(64 * 2 ** 20 + 14 * 64 * 64 * 4);
  expect(all).toBeGreaterThan(56 * 2 ** 20);
  for (const id of ids.slice(1)) await call(page, "remove", id);
  // Those that are left keep their texture for a while: a file that is drawn and had no place took some.
  expect((await widths(page)).filter((w) => w > 64).length).toBeGreaterThan(2);
  await draw(page, { image: art("128x128.svg"), w: 1024, h: 1024 });
  expect((await widths(page)).filter((w) => w > 64)).toEqual([1024, 1024]);
});

test("a PNG never grows, and makes no canvas", async ({ page }) => {
  await start(page);
  await draw(page, { image: art("40x20.png"), w: 320, h: 160 });
  const before = await page.evaluate(() => window.textures?.canvases);
  await call(page, "look", 0, 4);
  await frames(page, 5);
  expect((await textures(page)).map(({ w, levels }) => [w, levels])).toEqual([[40, 1]]);
  expect(await page.evaluate(() => window.textures?.canvases)).toBe(before);
  // The same look with an SVG makes some: this test sees them.
  await draw(page, { image: SVG, w: 320, h: 160 });
  expect(await page.evaluate(() => window.textures?.canvases)).toBeGreaterThan(before ?? 0);
});

test("with pixelated, an SVG keeps the pixels of its file, also beside a look that grows", async ({
  page,
}) => {
  await start(page);
  await draw(page, { image: SVG, w: 320, h: 160, pixelated: true });
  await frames(page, 3);
  expect(await widths(page)).toEqual([40]);
  const clip = { x: 80, y: 80, width: 320, height: 160 };
  const before = await page.screenshot({ clip });
  await draw(page, { image: SVG, w: 80, h: 40 }, { at: [0, 120] });
  expect((await page.screenshot({ clip })).equals(before)).toBe(true);
});

test("a look with pixelated does not keep the memory that another look of the file took", async ({
  page,
}) => {
  await start(page);
  await draw(page, { image: SVG, w: 320, h: 160, pixelated: true });
  const id = await draw(page, { image: SVG, w: 80, h: 40 }, { at: [0, 120] });
  expect(await widths(page)).toEqual([80]);
  await call(page, "remove", id);
  await expect.poll(() => widths(page)).toEqual([40]);
});
