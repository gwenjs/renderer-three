/** The browser takes the graphics context away, then gives it back (#74). */
import { expect, test } from "@playwright/test";
import { call, mapOf, open } from "../support/level.js";
import { colours, lose } from "../support/screen.js";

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
