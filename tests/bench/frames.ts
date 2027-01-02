/** How long the frames of a game run, and wait until their pixels are there. */
import type { Page } from "@playwright/test";

declare global {
  interface Window {
    /** How long each animation frame ran and was drawn, in milliseconds. */
    frameCosts: number[];
    /** How many squares the last frame drew. */
    frameSquares: number;
  }
}

/** Measure each frame of the pages that `page` opens from now on. */
export async function watchFrames(page: Page): Promise<void> {
  await page.addInitScript(() => {
    window.frameCosts = [];
    let start = 0;
    let squares = 0;
    const contexts = new Set<WebGL2RenderingContext>();
    const { clear, drawElements: draw } = WebGL2RenderingContext.prototype;
    // An empty scene draws nothing: its frame waits for its background, as the others do.
    WebGL2RenderingContext.prototype.clear = function (mask) {
      contexts.add(this);
      clear.call(this, mask);
    };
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
}

/** The mean time of the next frames of the game, once it is warm. */
export async function frameCost(page: Page, warmUp: number, frames: number): Promise<number> {
  const done = await page.evaluate(() => window.frameCosts.length);
  // `polling`: without it Playwright asks for animation frames too, and they are measured.
  await page.waitForFunction((n) => window.frameCosts.length >= n, done + warmUp + frames, {
    polling: 100,
  });
  const costs = await page.evaluate((from) => window.frameCosts.slice(from), done + warmUp);
  // The clock of the browser has steps of 0.1 ms: a mean sees under them, without the slowest tenth.
  const kept = costs.sort((a, b) => a - b).slice(0, Math.floor(costs.length * 0.9));
  return kept.reduce((sum, cost) => sum + cost, 0) / kept.length;
}

/** The middle value, or the mean of the two in the middle: one slow pass, or one lucky pass, does not move it. */
export function median(costs: readonly number[]): number {
  const sorted = [...costs].sort((a, b) => a - b);
  const [low = Number.NaN, high = low] = sorted.slice((costs.length - 1) / 2, costs.length / 2 + 1);
  return (low + high) / 2;
}
