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
      for (let at = 0; at < width * height; at += 1) {
        const [r = 0, g = 0, b = 0] = bytes.subarray(at * 4, at * 4 + 3);
        if (((r << 16) | (g << 8) | b) === empty) continue;
        const [x, y] = [at % width, Math.floor(at / width)];
        [left, top] = [Math.min(left, x), Math.min(top, y)];
        [right, bottom] = [Math.max(right, x + 1), Math.max(bottom, y + 1)];
      }
      if (right === 0) return [];
      return [left - width / 2, top - height / 2, right - left, bottom - top];
    },
    { data: png, empty: Number.parseInt(back.slice(1), 16) },
  );
}
