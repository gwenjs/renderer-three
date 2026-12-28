/** `#gwen/visual` (#28): a built game that names no renderer draws with this package. */
import { expect, test } from "@playwright/test";
import { colours } from "../support/screen.js";

test("a game that imports useBox from #gwen/visual is drawn by the module of this package", async ({
  page,
}) => {
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(error.message));
  await page.goto("http://127.0.0.1:4184/");
  await expect(page.locator("canvas")).toHaveCount(1);
  await expect
    .poll(() =>
      colours(page, [
        [100, 50],
        [119, 59],
        [122, 50],
      ]),
    )
    .toEqual(["#cc55aa", "#cc55aa", "#202020"]);
  expect(problems).toEqual([]);
});
