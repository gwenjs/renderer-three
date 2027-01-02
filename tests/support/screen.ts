import type { Page } from "@playwright/test";

/** A colour of the page as `#rrggbb`. */
export type Hex = string;

/** Read a picture of the page: the colour at each world point, for a camera at (0, 0) and zoom 1. */
export async function colours(
  page: Page,
  points: readonly (readonly [x: number, y: number])[],
): Promise<Hex[]> {
  const png = (await page.screenshot()).toString("base64");
  return page.evaluate(
    async ({ data, at }) => {
      const blob = await (await fetch(`data:image/png;base64,${data}`)).blob();
      const picture = await createImageBitmap(blob);
      const context = new OffscreenCanvas(picture.width, picture.height).getContext("2d");
      if (context === null) throw new Error("no 2D context");
      context.drawImage(picture, 0, 0);
      // Once for all the points: a read for each one takes seconds.
      const {
        data: bytes,
        width,
        height,
      } = context.getImageData(0, 0, picture.width, picture.height);
      return at.map(([x, y]) => {
        const first = (Math.floor(height / 2 + y) * width + Math.floor(width / 2 + x)) * 4;
        const [r = 0, g = 0, b = 0] = bytes.subarray(first, first + 3);
        return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, "0")}`;
      });
    },
    { data: png, at: points },
  );
}

/** Wait for `n` pictures of the page. */
export async function frames(page: Page, n = 3): Promise<void> {
  await page.evaluate(async (count) => {
    for (let i = 0; i < count; i += 1) {
      await new Promise((done) => requestAnimationFrame(done));
    }
  }, n);
}

/** Lose the context of the canvas, and wait until the game draws on the new one. */
export async function lose(page: Page): Promise<void> {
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

/** The graphics process of Chromium dies, and comes back: each canvas of the page that lived there is empty. */
export async function crash(page: Page): Promise<void> {
  const session = await page.context().browser()?.newBrowserCDPSession();
  if (session === undefined) throw new Error("no browser");
  await page.evaluate(() => {
    const canvas = document.querySelector("canvas");
    canvas?.addEventListener("webglcontextrestored", () => (canvas.dataset.back = ""));
  });
  // No answer comes: the process that gives it is the one that dies.
  session.send("Browser.crashGpuProcess").catch(() => {});
  await page.locator("canvas[data-back]").waitFor({ state: "attached" });
  await session.detach();
  await frames(page);
}

/**
 * How much of a box a scroll bar takes in this browser, in CSS pixels. A test of scroll bars proves nothing
 * where it is 0. This is so on a Mac, which draws them over the page: there, a rule gives them a width.
 */
export async function scrollBar(page: Page): Promise<number> {
  if (process.platform === "darwin") {
    await page.addStyleTag({ content: "::-webkit-scrollbar { width: 15px; height: 15px }" });
  }
  return page.evaluate(() => {
    const probe = document.createElement("div");
    probe.style.cssText = "position: fixed; width: 100px; height: 100px; overflow: scroll";
    document.body.append(probe);
    const { offsetWidth, clientWidth } = probe;
    probe.remove();
    return offsetWidth - clientWidth;
  });
}

/** The rectangle of the page that has another colour than `back`: its left, top, width and height. */
export async function extent(page: Page, back: Hex): Promise<number[]> {
  const png = (await page.screenshot()).toString("base64");
  return page.evaluate(
    async ({ data, empty }) => {
      const blob = await (await fetch(`data:image/png;base64,${data}`)).blob();
      const picture = await createImageBitmap(blob);
      const { width, height } = picture;
      const context = new OffscreenCanvas(width, height).getContext("2d");
      if (context === null) throw new Error("no 2D context");
      context.drawImage(picture, 0, 0);
      const { data: bytes } = context.getImageData(0, 0, width, height);
      let [left, top, right, bottom] = [width, height, 0, 0];
      // No array for a pixel: a dense screen has millions of them.
      for (let at = 0; at < width * height; at += 1) {
        const r = bytes[at * 4] ?? 0;
        const g = bytes[at * 4 + 1] ?? 0;
        const b = bytes[at * 4 + 2] ?? 0;
        if (((r << 16) | (g << 8) | b) === empty) continue;
        const x = at % width;
        const y = Math.floor(at / width);
        left = Math.min(left, x);
        top = Math.min(top, y);
        right = Math.max(right, x + 1);
        bottom = Math.max(bottom, y + 1);
      }
      if (right === 0) return [];
      return [left - width / 2, top - height / 2, right - left, bottom - top];
    },
    { data: png, empty: Number.parseInt(back.slice(1), 16) },
  );
}
