/** The pixels of a viewport are those that gwen gives, with a camera and without one (#56). */
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { add, call } from "../support/board.js";
import { frames } from "../support/screen.js";

declare global {
  interface Window {
    /** Where WebGL was told to draw, from the bottom of the canvas: `left,bottom,width,height`. */
    drawnIn?: string[];
  }
}

/** Notes where WebGL draws, and asks it to keep its picture: it forgets it after each frame. */
async function watchDraws(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const { getContext } = HTMLCanvasElement.prototype;
    Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
      value(this: HTMLCanvasElement, kind: string, options?: object) {
        return Reflect.apply(getContext, this, [kind, { ...options, preserveDrawingBuffer: true }]);
      },
    });
    const { scissor } = WebGL2RenderingContext.prototype;
    Object.defineProperty(WebGL2RenderingContext.prototype, "scissor", {
      value(this: WebGL2RenderingContext, ...rect: [number, number, number, number]) {
        window.drawnIn?.push(rect.join());
        Reflect.apply(scissor, this, rect);
      },
    });
  });
}

/** A line of the canvas, from its first side to its last one. */
interface Line {
  /** How many viewports draw each pixel. */
  readonly draws: readonly number[];
  /** The colour of each pixel. */
  readonly colours: readonly string[];
}

async function lineOf(page: Page, down: boolean): Promise<Line> {
  await page.evaluate(() => {
    window.drawnIn = [];
  });
  await frames(page);
  return page.locator("canvas").evaluate((canvas: HTMLCanvasElement, tall) => {
    const { width, height } = canvas;
    const length = tall ? height : width;
    const draws = Array.from({ length }, () => 0);
    // Three pictures give the same rectangles. Two draws in one same rectangle are not seen here:
    // `boxes.pw.ts` sees them, with a camera that is not at (0, 0).
    for (const rect of new Set(window.drawnIn)) {
      const [left = 0, bottom = 0, w = 0, h = 0] = rect.split(",").map(Number);
      const [start, size] = tall ? [height - bottom - h, h] : [left, w];
      for (let i = start; i < start + size; i += 1) draws[i] = (draws[i] ?? 0) + 1;
    }
    const context = new OffscreenCanvas(width, height).getContext("2d");
    if (context === null) throw new Error("no 2D context");
    context.drawImage(canvas, 0, 0);
    const { data } = tall
      ? context.getImageData(width >> 3, 0, 1, height)
      : context.getImageData(0, height >> 3, width, 1);
    const colours = draws.map((_, i) => data.slice(i * 4, i * 4 + 4).join(" "));
    return { draws, colours };
  }, down);
}

/** The viewports that have a camera. The first one is the reference: gwen computes both rectangles. */
const FILMED = [["main", "right"], [], ["main"], ["right"]] as const;

for (const density of [1, 1.25, 1.5, 2]) {
  test.describe(`at density ${density}`, () => {
    test.use({ deviceScaleFactor: density });

    for (const [down, sizes] of [
      [false, [401, 402]],
      [false, [403, 1004]],
      [true, [401, 402]],
      [true, [403, 1004]],
    ] as const) {
      test(`two viewports, one ${down ? "over" : "beside"} the other, draw each pixel once, the same ones with a camera and without, in ${sizes.join(" and ")} pixels`, async ({
        page,
      }) => {
        await watchDraws(page);
        await page.goto("http://127.0.0.1:4183/");
        await page.waitForFunction(() => window.boardLab?.stop !== undefined);
        // Two boxes that meet at (0, 0): each viewport shows its middle, so its two sides are known.
        const look = { w: 4000, h: 4000 };
        const side = 2000;
        await add(page, {
          at: down ? [0, -side] : [-side, 0],
          looks: [{ ...look, color: "#00ff00" }],
        });
        await add(page, {
          at: down ? [0, side] : [side, 0],
          looks: [{ ...look, color: "#0000ff" }],
        });
        const wrong: string[] = [];
        for (const size of sizes) {
          await page.setViewportSize(
            down ? { width: 300, height: size } : { width: size, height: 300 },
          );
          for (const at of [0.5, 0.8, 0.3]) {
            await call(page, "split", at, down);
            let reference: readonly string[] | undefined;
            for (const filmed of FILMED) {
              await call(page, "film", filmed);
              const { draws, colours } = await lineOf(page, down);
              const name = `${size} cut at ${at}, cameras: ${filmed.join(" and ") || "none"}`;
              for (const [i, times] of draws.entries()) {
                if (times !== 1)
                  wrong.push(`${name}: ${i} of ${draws.length} is drawn ${times} times`);
              }
              reference ??= colours;
              const other = colours.filter((colour, i) => colour !== reference?.[i]).length;
              if (other > 0) wrong.push(`${name}: ${other} pixels are not those of two cameras`);
            }
            expect(new Set(reference).size, "the two boxes are seen").toBeGreaterThan(1);
          }
        }
        expect(wrong).toEqual([]);
      });
    }
  });
}
