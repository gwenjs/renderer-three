/** What 1,000 moving boxes, or pictures, cost in one frame (#28). */
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

const ROUNDS = 5;
const WARM_UP = 120;
const FRAMES = 300;

declare global {
  interface Window {
    /** How long each animation frame ran and was drawn, in milliseconds. */
    frameCosts: number[];
    /** How many squares the last frame drew. */
    frameSquares: number;
  }
}

/** The mean time of the frames of a game that draws its crowd in one way. */
async function frameCost(page: Page, draw: string): Promise<number> {
  await page.goto(`http://127.0.0.1:4185/?${draw}`);
  // `polling`: without it Playwright asks for animation frames too, and they are measured.
  await page.waitForFunction((n) => window.frameCosts.length >= n, WARM_UP + FRAMES, {
    polling: 100,
  });
  expect(await page.evaluate(() => window.frameSquares), `squares of ${draw}`).toBe(1000);
  const costs = await page.evaluate((from) => window.frameCosts.slice(from), WARM_UP);
  // The clock of the browser has steps of 0.1 ms: a mean sees under them, without the slowest tenth.
  const kept = costs.sort((a, b) => a - b).slice(0, Math.floor(costs.length * 0.9));
  return kept.reduce((sum, cost) => sum + cost, 0) / kept.length;
}

test("1,000 moving boxes, or pictures of one file, cost at most 2 times one mesh for all, and less than half of one mesh for each", async ({
  page,
}) => {
  await page.addInitScript(() => {
    window.frameCosts = [];
    let start = 0;
    let squares = 0;
    const contexts = new Set<WebGL2RenderingContext>();
    const draw = WebGL2RenderingContext.prototype.drawElements;
    WebGL2RenderingContext.prototype.drawElements = function (...given) {
      contexts.add(this);
      squares += given[1] / 6;
      draw.apply(this, given);
    };
    // The game draws in a promise, after its animation frame returns: the frame ends with the next task.
    const { port1, port2 } = new MessageChannel();
    const pixel = new Uint8Array(4);
    port1.onmessage = () => {
      // The graphics commands run in another process: a read waits for them.
      for (const gl of contexts) gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      window.frameCosts.push(performance.now() - start);
      window.frameSquares = squares;
    };
    const request = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (run) =>
      request((time) => {
        start = performance.now();
        squares = 0;
        port2.postMessage(0);
        run(time);
      });
  });
  const best = { boxes: Infinity, images: Infinity, one: Infinity, each: Infinity };
  for (let round = 0; round < ROUNDS; round += 1) {
    for (const draw of ["boxes", "images", "one", "each"] as const) {
      best[draw] = Math.min(best[draw], await frameCost(page, draw));
    }
  }
  process.stdout.write(`FRAME_MS ${JSON.stringify(best)}\n`);
  for (const looks of ["boxes", "images"] as const) {
    expect(best[looks], looks).toBeLessThanOrEqual(2 * best.one);
    expect(best[looks], looks).toBeLessThan(best.each / 2);
  }
});
