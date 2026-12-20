/** The WebGL buffers of a built 3D game across scene round trips (#14). Real build, real Chromium. */
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

declare global {
  interface Window {
    /** Live WebGL buffers of the page: created and not yet deleted. */
    liveBuffers?: () => number;
  }
}

/** Count every buffer the page creates and deletes on a WebGL2 context, before the game boots. */
async function watchBuffers(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const proto = WebGL2RenderingContext.prototype;
    const create = proto.createBuffer;
    const remove = proto.deleteBuffer;
    const live = new Set<WebGLBuffer>();
    proto.createBuffer = function createBuffer(this: WebGL2RenderingContext) {
      const buffer = create.call(this);
      live.add(buffer);
      return buffer;
    };
    proto.deleteBuffer = function deleteBuffer(
      this: WebGL2RenderingContext,
      buffer: WebGLBuffer | null,
    ) {
      if (buffer !== null) live.delete(buffer);
      remove.call(this, buffer);
    };
    window.liveBuffers = () => live.size;
  });
}

/** Wait for `n` animation frames of the page: the engine renders once per frame. */
async function frames(page: Page, n: number): Promise<void> {
  await page.evaluate(async (count) => {
    for (let i = 0; i < count; i += 1) {
      await new Promise((done) => requestAnimationFrame(done));
    }
  }, n);
}

const buffers = (page: Page): Promise<number> => page.evaluate(() => window.liveBuffers?.() ?? -1);

/** Replace the current scene, then let the engine render 3 frames. */
async function go(page: Page, scene: "garage" | "street"): Promise<void> {
  const ok = await page.evaluate(async (name) => {
    const result = await window.garageLab?.go(name);
    return result?.ok ?? false;
  }, scene);
  expect(ok, `replace("${scene}")`).toBe(true);
  await frames(page, 3);
}

test("WebGL buffers: 12 in the garage, 0 after leaving, 0 after 1 and 5 round trips, 12 back in", async ({
  page,
}) => {
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(error.message));
  page.on("console", (message) => {
    // The built page keeps a stray `/@gwenjs/gwen-entry` tag that answers 404; the game runs from its bundle.
    if (message.type() === "error" && !message.text().startsWith("Failed to load resource")) {
      problems.push(message.text());
    }
  });
  await watchBuffers(page);
  await page.goto("/");
  await expect.poll(() => buffers(page), { timeout: 15_000 }).toBeGreaterThan(0);
  await frames(page, 3);
  const series = { inGarage: await buffers(page), afterLeaving: 0, afterOneTrip: 0, afterFive: 0 };
  await go(page, "street");
  series.afterLeaving = await buffers(page);
  await go(page, "garage");
  await go(page, "street");
  series.afterOneTrip = await buffers(page);
  for (let trip = 2; trip <= 5; trip += 1) {
    await go(page, "garage");
    await go(page, "street");
  }
  series.afterFive = await buffers(page);
  await go(page, "garage");
  const backIn = await buffers(page);
  test.info().annotations.push({
    type: "buffers",
    description: JSON.stringify({ ...series, backIn }),
  });
  expect({ ...series, backIn }).toEqual({
    inGarage: 12,
    afterLeaving: 0,
    afterOneTrip: 0,
    afterFive: 0,
    backIn: 12,
  });
  expect(problems).toEqual([]);
});
