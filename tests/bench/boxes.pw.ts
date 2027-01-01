/** What 1,000 moving boxes, or pictures, cost in one frame (#28). */
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { frameCost, median, watchFrames } from "./frames.js";

const WAYS = ["boxes", "images", "one", "each"] as const;
const PASSES = 5;

/** The mean time of the frames of a game that draws its crowd in one way. */
async function crowdCost(page: Page, draw: string): Promise<number> {
  await page.goto(`http://127.0.0.1:4185/?${draw}`);
  await page.waitForFunction(() => window.frameCosts.length > 0, undefined, { polling: 100 });
  const cost = await frameCost(page);
  expect(await page.evaluate(() => window.frameSquares), `squares of ${draw}`).toBe(1000);
  return cost;
}

test("1,000 moving boxes, or pictures of one file, cost at most 2 times one mesh for all, and less than a tenth of the way to one mesh for each", async ({
  page,
}) => {
  await watchFrames(page);
  const passes: Record<(typeof WAYS)[number], number[]> = {
    boxes: [],
    images: [],
    one: [],
    each: [],
  };
  // One pass after the other: a slow moment of the machine is in one value of each way.
  for (let pass = 0; pass < PASSES; pass += 1) {
    for (const way of WAYS) passes[way].push(await crowdCost(page, way));
  }
  process.stdout.write(`FRAME_MS ${JSON.stringify(passes)}\n`);
  const [one, each] = [median(passes.one), median(passes.each)];
  // The two limits start from `one`: too slow, it would hide the price of the looks. In CI it was at most 0.49.
  expect(one / each, "one mesh for all, of one mesh for each").toBeLessThan(0.6);
  for (const looks of ["boxes", "images"] as const) {
    const cost = median(passes[looks]);
    // `soft`: a fault is told by each limit that sees it, not only by the first.
    expect.soft(cost, looks).toBeLessThanOrEqual(2 * one);
    // One mesh for all is the least that these squares cost: what is over it is the price of the looks.
    const limit = one + (each - one) / 10;
    expect.soft(cost, `${looks}, a tenth of the way to one mesh for each`).toBeLessThan(limit);
  }
});
