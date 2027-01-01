/** What a map of 100 by 40 tiles costs in one frame, over an empty scene (#71, A5). */
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { art, call, gridOf, open } from "../support/level.js";
import { frameCost, median, watchFrames } from "./frames.js";

const WAYS = ["empty", "plain", "map"] as const;
const PASSES = 5;
const MAP = { grid: gridOf(100, 40), image: art("sheet.png"), at: [-800, -320] } as const;

/** How many pixels of the canvas show the background: the blue of the game. */
const bare = (page: Page): Promise<number> =>
  page.locator("canvas").evaluate((canvas: HTMLCanvasElement) => {
    const { width, height } = canvas;
    const context = new OffscreenCanvas(width, height).getContext("2d");
    if (context === null) throw new Error("no 2D context");
    context.drawImage(canvas, 0, 0);
    const pixels = new Uint32Array(context.getImageData(0, 0, width, height).data.buffer);
    return pixels.filter((pixel) => pixel === 0xffff0000).length;
  });

/** The mean time of the frames of a game whose camera moves at each one. */
async function levelCost(page: Page, way: (typeof WAYS)[number]): Promise<number> {
  await open(page, "http://127.0.0.1:4177/");
  if (way === "plain") await call(page, "plain", "/art/sheet.png");
  if (way === "map") await call(page, "add", { tiles: [MAP] });
  await call(page, "drift");
  const cost = await frameCost(page, 30, 120);
  expect((await call(page, "info"))[0], `draw calls of ${way}`).toBe(way === "empty" ? 0 : 1);
  expect(await bare(page), `background in ${way}`).toBe(way === "empty" ? 1280 * 720 : 0);
  return cost;
}

test("a map of 100 by 40 tiles costs at most 2 times one plain picture over the full screen", async ({
  page,
}) => {
  await watchFrames(page);
  const passes: Record<(typeof WAYS)[number], number[]> = { empty: [], plain: [], map: [] };
  // One pass after the other: a slow moment of the machine is in one value of each way.
  for (let pass = 0; pass < PASSES; pass += 1) {
    for (const way of WAYS) passes[way].push(await levelCost(page, way));
  }
  const card = await page.evaluate(() => {
    const gl = new OffscreenCanvas(1, 1).getContext("webgl2");
    const names = gl?.getExtension("WEBGL_debug_renderer_info");
    return String(names && gl?.getParameter(names.UNMASKED_RENDERER_WEBGL));
  });
  const empty = median(passes.empty);
  const [plain, map] = [median(passes.plain) - empty, median(passes.map) - empty];
  process.stdout.write(
    `TILES_MS ${JSON.stringify({ card, passes, plain, map, times: map / plain })}\n`,
  );
  expect(plain, "a plain picture costs something").toBeGreaterThan(0);
  expect(map / plain).toBeLessThanOrEqual(2);
});
