/** A box of `@gwenjs/renderer-html` is over the same box of the canvas, whatever `body` holds (gwenjs/gwen#2336). */
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { extent, frames } from "../support/screen.js";

test.use({ viewport: { width: 800, height: 600 } });

/** Where a box stands in the page: its left, top, right and bottom, from the middle of the window. */
type Sides = readonly number[];

/** Opens the game in a page with this CSS and this text in `body`. The page and the canvas are black. */
async function openWith(page: Page, search: string, css: string, text: string): Promise<void> {
  const url = `http://127.0.0.1:4188/${search}`;
  await page.route(url, async (route) => {
    const response = await route.fetch();
    const html = (await response.text())
      .replace(
        "<style></style>",
        `<style>html { background: #000 } body { margin: 0 } ${css}</style>`,
      )
      .replace("<body>", `<body>${text}`);
    await route.fulfill({ response, body: html });
  });
  await page.goto(url);
  await page.locator("canvas").waitFor({ state: "attached" });
  await frames(page, 5);
}

/** The blue box of renderer-html. Its layers are hidden after: the canvas is seen alone. */
function takeHtmlBox(page: Page): Promise<Sides> {
  return page.evaluate(() => {
    const layers = [...document.querySelectorAll<HTMLElement>("[data-gwen-layer]:not(canvas)")];
    const box = layers
      .flatMap((layer) => [...layer.querySelectorAll("*")])
      .find((part) => getComputedStyle(part).backgroundColor === "rgb(0, 0, 255)");
    if (box === undefined) throw new Error("no box of renderer-html");
    const { left, top, right, bottom } = box.getBoundingClientRect();
    for (const layer of layers) layer.style.display = "none";
    const [x, y] = [innerWidth / 2, innerHeight / 2];
    return [left - x, top - y, right - x, bottom - y];
  });
}

/** The box that is seen on the canvas: all that is not black. */
async function drawnBox(page: Page): Promise<Sides> {
  const [left = 0, top = 0, width = 0, height = 0] = await extent(page, "#000000");
  return [left, top, left + width, top + height];
}

const TEXT = '<span style="color: transparent">Loading</span>';
for (const [search, game, own] of [
  ["", "a game of the size of its page", 600],
  ["?640x360", "a game of 640 by 360", 360],
] as const) {
  for (const [name, css, text, height] of [
    ["empty", "", "", own],
    ["with a text", "", TEXT, own],
    ["with a padding", "body { padding: 10px }", "", own],
    ["with a text and a height", "body { height: 100vh }", TEXT, 600],
  ] as const) {
    test(`${game}, in a body ${name}: the two boxes are at one place`, async ({ page }) => {
      await openWith(page, search, css, text);
      const html = await takeHtmlBox(page);
      const drawn = await drawnBox(page);
      // A canvas that is stretched has soft sides: a part of a pixel counts as one.
      const apart = html.map((side, i) => Math.abs(side - (drawn[i] ?? 0)));
      expect(Math.max(...apart), `${html} and ${drawn}`).toBeLessThanOrEqual(1);
      const canvas = await page.locator("canvas").boundingBox();
      expect(canvas).toEqual({ x: 0, y: 0, width: 800, height });
    });
  }
}
