/** The browser takes the graphics context away, then gives it back (#74). */
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { call, mapOf, open } from "../support/level.js";
import { colours, frames } from "../support/screen.js";

/** Lose the context of the canvas, and wait until the game draws on the new one. */
async function lose(page: Page): Promise<void> {
  await page.locator("canvas").evaluate(async (canvas: HTMLCanvasElement) => {
    const tool = canvas.getContext("webgl2")?.getExtension("WEBGL_lose_context");
    if (!tool) throw new Error("no WEBGL_lose_context");
    const heard = (name: string) =>
      new Promise((done) => canvas.addEventListener(name, done, { once: true }));
    const lost = heard("webglcontextlost");
    tool.loseContext();
    await lost;
    const restored = heard("webglcontextrestored");
    // The browser refuses it until the event is over.
    setTimeout(() => tool.restoreContext());
    await restored;
  });
  await frames(page);
}

test.use({ viewport: { width: 400, height: 200 } });

test("after a lost context, the background has the clearColor of the game, twice", async ({
  page,
}) => {
  await open(page);
  for (const time of [0, 1, 2]) {
    expect(await colours(page, [[0, 0]]), `${time} times`).toEqual(["#0000ff"]);
    await lose(page);
  }
});

test("after a lost context, two viewports are still drawn, each in its part", async ({ page }) => {
  await open(page);
  await call(page, "split");
  await call(page, "look", 0, 0, 1, 0, "right");
  await call(page, "add", { tiles: [mapOf([16], 1, 1)] });
  const places = [
    [-96, 4],
    [104, 4],
    [-4, 4],
  ] as const;
  const before = await colours(page, places);
  expect(new Set(before).size).toBe(2);
  await lose(page);
  expect(await colours(page, places)).toEqual(before);
});
