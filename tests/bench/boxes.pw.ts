/** What 1,000 moving boxes cost in one frame (#28). A wall-clock gate: run it on a quiet machine. */
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

const ROUNDS = 5;
const WARM_UP = 120;
const FRAMES = 300;

declare global {
  interface Window {
    /** How long each animation frame ran and was drawn, in milliseconds. */
    frameCosts: number[];
  }
}

/** The mean time of the frames of a game that draws its crowd in one way. */
async function frameCost(page: Page, draw: string): Promise<number> {
  await page.goto(`http://127.0.0.1:4185/?${draw}`);
  await page.waitForFunction((n) => window.frameCosts.length >= n, WARM_UP + FRAMES);
  const costs = await page.evaluate((from) => window.frameCosts.slice(from), WARM_UP);
  // The clock of the browser has steps of 0.1 ms: a mean sees under them, without the slowest tenth.
  const kept = costs.sort((a, b) => a - b).slice(0, Math.floor(costs.length * 0.9));
  return kept.reduce((sum, cost) => sum + cost, 0) / kept.length;
}

test("1,000 moving boxes cost at most 2 times one mesh for all, and less than half of one mesh for each", async ({
  page,
}) => {
  await page.addInitScript(() => {
    window.frameCosts = [];
    // The graphics commands run in another process: without a wait, their cost is not in the frame.
    const contexts = new Set<WebGL2RenderingContext>();
    const draw = WebGL2RenderingContext.prototype.drawElements;
    WebGL2RenderingContext.prototype.drawElements = function (...given) {
      contexts.add(this);
      draw.apply(this, given);
    };
    const pixel = new Uint8Array(4);
    const request = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (run) =>
      request((time) => {
        const start = performance.now();
        run(time);
        for (const gl of contexts) gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
        window.frameCosts.push(performance.now() - start);
      });
  });
  const best = { boxes: Infinity, one: Infinity, each: Infinity };
  for (let round = 0; round < ROUNDS; round += 1) {
    for (const draw of ["boxes", "one", "each"] as const) {
      best[draw] = Math.min(best[draw], await frameCost(page, draw));
    }
  }
  process.stdout.write(`FRAME_MS ${JSON.stringify(best)}\n`);
  expect(best.boxes).toBeLessThanOrEqual(2 * best.one);
  expect(best.boxes).toBeLessThan(best.each / 2);
});
