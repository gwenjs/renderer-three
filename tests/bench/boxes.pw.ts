/** What 1,000 moving boxes, or pictures, cost in one frame (#28). */
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { frameCost, median, watchFrames } from "./frames.js";

const WAYS = ["boxes", "images", "one", "each"] as const;
type Way = (typeof WAYS)[number];
/** Each way plays in each place, and after each other way: what one leaves is not always paid by the same. */
const TURNS: readonly (readonly Way[])[] = [
  ["boxes", "images", "each", "one"],
  ["images", "one", "boxes", "each"],
  ["one", "each", "images", "boxes"],
  ["each", "boxes", "one", "images"],
];
/** How many times the four turns play. */
const LAPS = 8;

/** The mean time of the frames of the crowd, drawn in one way. */
async function crowdCost(page: Page, way: Way): Promise<number> {
  await page.evaluate((draw) => window.crowd?.(draw), way);
  const cost = await frameCost(page, 15, 45);
  expect(await page.evaluate(() => window.frameSquares), `squares of ${way}`).toBe(1000);
  return cost;
}

test("1,000 moving boxes, or pictures of one file, cost at most 1.7 times one mesh for all, and less than 8.8 % of the way to one mesh for each", async ({
  page,
}) => {
  await watchFrames(page);
  await page.goto("http://127.0.0.1:4185/");
  await page.waitForFunction(() => window.crowd !== undefined, undefined, { polling: 100 });
  // The first ones pay for the textures and the compiler of the browser.
  for (const way of WAYS) await crowdCost(page, way);
  const rounds: Record<Way, number>[] = [];
  for (let lap = 0; lap < LAPS; lap += 1)
    for (const turn of TURNS) {
      const costs: Record<Way, number> = { boxes: 0, images: 0, one: 0, each: 0 };
      for (const way of turn) costs[way] = await crowdCost(page, way);
      rounds.push(costs);
    }
  process.stdout.write(`FRAME_MS ${JSON.stringify(rounds)}\n`);
  // Each limit compares the ways of one round, a few seconds apart, then takes the median of these ratios.
  const middle = (share: (costs: Record<Way, number>) => number): number =>
    median(rounds.map(share));
  // The limits were 0.6, 2 and 0.1 when each way had a page of its own. This measure finds the way from `one` to
  // `each` up to 13 % longer, and `one` up to 17 % dearer: the limits are lower in proportion, to let nothing more through.
  // The two others start from `one`: too slow, it would hide the price of the looks. In CI it was at most 0.44.
  expect(
    middle(({ one, each }) => one / each),
    "one mesh for all, of one mesh for each",
  ).toBeLessThan(0.53);
  for (const looks of ["boxes", "images"] as const) {
    // `soft`: a fault is told by each limit that sees it, not only by the first.
    expect
      .soft(
        middle((costs) => costs[looks] / costs.one),
        looks,
      )
      .toBeLessThanOrEqual(1.7);
    // One mesh for all is the least that these squares cost: what is over it is the price of the looks.
    const share = middle((costs) => (costs[looks] - costs.one) / (costs.each - costs.one));
    expect.soft(share, `${looks}, on the way to one mesh for each`).toBeLessThan(0.088);
  }
});
