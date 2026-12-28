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
      return at.map(([x, y]) => {
        const left = picture.width / 2 + x;
        const top = picture.height / 2 + y;
        const [r = 0, g = 0, b = 0] = context.getImageData(left, top, 1, 1).data;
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
