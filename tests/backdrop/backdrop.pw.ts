import { expect } from "@playwright/test";
import { checkBackdrop, DRAWING_VIEWPORT } from "@gwenjs/plugin-conformance/backdrop";
import { test } from "../support/display.js";

for (const density of [1, 2]) {
  test.describe(`density ${density}`, () => {
    test.use({ viewport: DRAWING_VIEWPORT, deviceScaleFactor: density });

    test("the renderer draws the map, with no gap, and turns it with the camera", async ({
      page,
    }) => {
      test.setTimeout(90_000);
      const errors: string[] = [];
      page.on("console", (line) => line.type() === "error" && errors.push(line.text()));
      page.on("pageerror", (error) => errors.push(error.message));
      await page.goto("/");
      // A gap shows the page: no tile is black.
      await page.addStyleTag({ content: "body { background: #000 }" });
      expect(await checkBackdrop(page, { density })).toEqual([]);
      expect(errors).toEqual([]);
    });
  });
}
