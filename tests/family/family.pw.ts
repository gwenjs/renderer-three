/** The renderer beside `@gwenjs/renderer-html` and `@gwenjs/camera2d` in one built game (#28). */
import { expect, test } from "@playwright/test";
import { colours } from "../support/screen.js";

test.beforeEach(async ({ page }) => {
  await page.goto("/");
});

test("with contracts.visual on this package, the boxes are on three.js and the score is on HTML", async ({
  page,
}) => {
  const text = page.getByText("SCORE 12");
  await expect.poll(() => colours(page, [[0, 0]])).toEqual(["#cc55aa"]);
  const box = await text.boundingBox();
  if (box === null) throw new Error("the score has no box");
  // The points of the text, from the middle of the screen.
  const inText = Array.from({ length: Math.floor(box.width) * 20 }, (_, i): [number, number] => [
    Math.floor(box.x) - 640 + (i % Math.floor(box.width)),
    Math.floor(box.y) - 360 + Math.floor(i / Math.floor(box.width)),
  ]);
  // The text is in front of the canvas.
  expect(await colours(page, inText)).toContain("#ffffff");
  // Without the canvas the box is gone, and the text is still there.
  await page.locator("canvas").evaluate((canvas) => canvas.remove());
  expect(await colours(page, [[0, 0]])).toEqual(["#ffffff"]);
  await expect(text).toBeVisible();
});

test("a camera of @gwenjs/camera2d follows at zoom 2, and objects 100 units deep are not cut", async ({
  page,
}) => {
  // 40 by 20 at zoom 2 is 80 by 40, and 60 units are 120 pixels.
  const at = [
    [0, 0],
    [38, 18],
    [44, 0],
    [120, 0],
    [-120, 0],
  ] as const;
  await expect
    .poll(() => colours(page, at))
    .toEqual(["#cc55aa", "#cc55aa", "#202020", "#0000ff", "#ff0000"]);
});
