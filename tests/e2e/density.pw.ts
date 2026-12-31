/**
 * A pixel of the canvas is a pixel of the screen at a density like 1.25 too, wherever the game is. Each test
 * starts a browser at that density: `deviceScaleFactor` of Playwright lays the page out at 1, then
 * scales it, so a canvas that is right is blurred there.
 */
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium, expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { add, call } from "../support/board.js";
import { frames, scrollBar } from "../support/screen.js";

declare global {
  interface Window {
    /** Each picture that the browser showed since the last look: see `watchPictures`. */
    shownPictures?: Picture[];
  }
}

/** What the browser showed for one frame. */
interface Picture {
  /** The pixels of the canvas, as `505x301`. */
  readonly own: string;
  /** The colour in the middle of the canvas, as `0xrrggbb`: -1 when the picture was taken away. */
  readonly middle: number;
  /** How many times the game drew something since the picture before. */
  readonly draws: number;
  /** How far the left side of the blue actor is from where gwen put it, in pixels of the canvas. */
  readonly off: number;
}

const BOARD = "http://127.0.0.1:4183/";
/** No GPU on the CI runner: WebGL runs on SwiftShader. */
const WEBGL = ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"];
const DENSITIES = [1, 1.1, 1.25, 1.5, 1.75, 2];
const [GREEN, BLUE] = ["#00ff00", "#0000ff"] as const;
/** A part of a page: `body` has its place and its size, and the page behind is red. */
const PART =
  "html { background: red } body { margin: 0; left: 41px; top: 21px; width: 505px; height: 301px }";

/** Run `play` on a page of a screen of this density, with the scroll bars of a desktop. */
async function onScreen(density: number, play: (page: Page) => Promise<void>): Promise<void> {
  const browser = await chromium.launch({
    args: [`--force-device-scale-factor=${density}`, ...WEBGL],
    ignoreDefaultArgs: ["--hide-scrollbars"],
  });
  try {
    const page = await browser.newPage({ viewport: null });
    const problems: string[] = [];
    page.on("pageerror", (error) => problems.push(error.message));
    await play(page);
    expect(await page.evaluate(() => devicePixelRatio)).toBeCloseTo(density, 5);
    expect(problems).toEqual([]);
  } finally {
    await browser.close();
  }
}

/** Open the board in a page with this CSS, and no other rule. */
async function openWith(page: Page, css: string): Promise<void> {
  await page.route(BOARD, async (route) => {
    const response = await route.fetch();
    const body = (await response.text()).replace(/<style>[^]*<\/style>/, `<style>${css}</style>`);
    await route.fulfill({ response, body });
  });
  await page.goto(BOARD);
  await page.waitForFunction(() => window.boardLab?.stop !== undefined);
  await frames(page);
}

/** Give the window a size, in CSS pixels: the browser makes it a whole number of pixels of the screen. */
async function resizeWindow(page: Page, width: number, height: number): Promise<void> {
  const session = await page.context().newCDPSession(page);
  const { windowId } = await session.send("Browser.getWindowForTarget");
  await session.send("Browser.setWindowBounds", { windowId, bounds: { width, height } });
  const near = ([w, h]: readonly [number, number]) =>
    Math.abs(innerWidth - w) <= 1 && Math.abs(innerHeight - h) <= 1;
  await page.waitForFunction(near, [width, height] as const);
  await frames(page, 5);
}

/** Give `body` this CSS. */
async function give(page: Page, css: Record<string, string>): Promise<void> {
  await page.evaluate((rules) => void Object.assign(document.body.style, rules), css);
  await frames(page, 5);
}

/**
 * How many pixels of the screen, in the box of the canvas, are wrong: `blurred`, not a black square beside a
 * white one; `uncovered`, the red page behind a game that is green.
 */
async function count(page: Page, kind: "blurred" | "uncovered", shot?: string): Promise<number> {
  const png = shot ?? (await page.screenshot()).toString("base64");
  const [found, smallest] = await page.evaluate(
    async ({ data, blur }) => {
      const blob = await (await fetch(`data:image/png;base64,${data}`)).blob();
      const shot = await createImageBitmap(blob);
      const context = new OffscreenCanvas(shot.width, shot.height).getContext("2d");
      const canvas = document.querySelector("canvas");
      if (context === null || canvas === null) throw new Error("no canvas");
      context.drawImage(shot, 0, 0);
      const box = canvas.getBoundingClientRect();
      // A side at 57.5 pixels is told as 57.499998, and the browser puts it on 58.
      const [left, top] = [box.left, box.top].map((side) =>
        Math.round(side * devicePixelRatio + 0.001),
      );
      if (left === undefined || top === undefined) throw new Error("no place");
      // Its own size: with another one than its box, the picture is scaled, so it is wrong everywhere.
      const width = Math.min(canvas.width, shot.width - left);
      const height = Math.min(canvas.height, shot.height - top);
      const { data: bytes } = context.getImageData(left, top, width, height);
      let wrong = 0;
      for (let i = 0; i < width * height; i += 1) {
        const [r = 0, g = 0, b = 0, , next = 0] = bytes.subarray(i * 4, i * 4 + 5);
        if (!blur) wrong += r > 0 ? 1 : 0;
        else if ((r !== 0 && r !== 255) || g !== r || b !== r) wrong += 1;
        else if (i % width < width - 1 && next !== 255 - r) wrong += 1;
      }
      return [wrong, Math.min(width, height)] as const;
    },
    { data: png, blur: kind === "blurred" },
  );
  expect(smallest, "the canvas is seen").toBeGreaterThan(100);
  return found;
}

/**
 * Notes each picture of the page. The note is a task that starts in a frame: it runs after the browser has
 * drawn that frame. WebGL then forgets its picture, so the page asks it to keep it.
 */
async function watchPictures(page: Page): Promise<() => Promise<Picture[]>> {
  await page.addInitScript(() => {
    const { getContext } = HTMLCanvasElement.prototype;
    Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
      value(this: HTMLCanvasElement, kind: string, options?: object) {
        return Reflect.apply(getContext, this, [kind, { ...options, preserveDrawingBuffer: true }]);
      },
    });
    let draws = 0;
    const proto = WebGL2RenderingContext.prototype;
    const { drawElements, drawElementsInstanced } = proto;
    proto.drawElements = function counted(...of) {
      draws += 1;
      drawElements.apply(this, of);
    };
    proto.drawElementsInstanced = function counted(...of) {
      draws += 1;
      drawElementsInstanced.apply(this, of);
    };
    const copy = new OffscreenCanvas(1, 1);
    const { port1, port2 } = new MessageChannel();
    port1.addEventListener("message", () => {
      const canvas = document.querySelector("canvas");
      const row = copy.getContext("2d", { willReadFrequently: true });
      if (canvas === null || row === null) return;
      const { width, height } = canvas;
      copy.width = width;
      row.drawImage(canvas, 0, -(height >> 1));
      const { data } = row.getImageData(0, 0, width, 1);
      const colours = Array.from(
        { length: width },
        (_, x) =>
          ((data[x * 4] ?? 0) << 16) | ((data[x * 4 + 1] ?? 0) << 8) | (data[x * 4 + 2] ?? 0),
      );
      const place = (window.boardLab?.place?.() ?? 0) - 20;
      const off = colours.indexOf(0xff) - (canvas.offsetWidth / 2 + place) * devicePixelRatio;
      const middle = data[(width >> 1) * 4 + 3] === 0 ? -1 : (colours[width >> 1] ?? -1);
      (window.shownPictures ??= []).push({ own: `${width}x${height}`, middle, draws, off });
      draws = 0;
    });
    port1.start();
    const next = (): void => {
      port2.postMessage(0);
      requestAnimationFrame(next);
    };
    requestAnimationFrame(next);
  });
  return () =>
    page.evaluate(() => {
      const shown = window.shownPictures ?? [];
      window.shownPictures = [];
      return shown;
    });
}

for (const density of DENSITIES) {
  test(`at density ${density}, the canvas is sharp in a page of the developer, at each width of the window`, async () => {
    await onScreen(density, async (page) => {
      const seen: string[] = [];
      for (const [name, css] of [
        ["a margin of 8", "html { height: 100% } body { height: calc(100% - 16px) }"],
        ["a full window", "html, body { height: 100%; margin: 0 }"],
        ["300 wide", "html, body { height: 100% } body { margin: 0 auto; width: 300px }"],
      ] as const) {
        await openWith(page, css);
        await call(page, "chessboard");
        for (const width of [401, 402, 403, 404]) {
          await resizeWindow(page, width, width - 100);
          const wrong = await count(page, "blurred");
          if (wrong > 0) seen.push(`${name}, ${width}: ${wrong}`);
        }
        await page.unroute(BOARD);
      }
      expect(seen).toEqual([]);
    });
  });

  test(`at density ${density}, one view or two cover the canvas`, async () => {
    await onScreen(density, async (page) => {
      await openWith(page, PART);
      await add(page, { looks: [{ w: 4000, h: 4000, color: GREEN }] });
      for (const views of ["one view", "two views"]) {
        if (views === "two views") await call(page, "split");
        for (const left of ["41px", "41.3px", "41.7px", "42.3px"]) {
          await give(page, { left });
          expect(await count(page, "uncovered"), `${views} at ${left}`).toBe(0);
        }
      }
      // A menu stops the game, not its pictures.
      await call(page, "push", "menu");
      await give(page, { left: "41.3px" });
      expect(await count(page, "uncovered"), "under a menu").toBe(0);
      const own = (): Promise<string> =>
        page.locator("canvas").evaluate((one: HTMLCanvasElement) => `${one.width}x${one.height}`);
      const counted = await page.locator("canvas").evaluate(
        (canvas) =>
          new Promise<string>((done) => {
            const observer = new ResizeObserver(([entry]) => {
              const size = entry?.devicePixelContentBoxSize[0];
              observer.disconnect();
              done(`${size?.inlineSize}x${size?.blockSize}`);
            });
            observer.observe(canvas, { box: "device-pixel-content-box" });
          }),
      );
      expect(await own(), "under a menu").toBe(counted);
      // A size that changes, then comes back before the next picture.
      await page.evaluate(() => {
        for (const width of ["400px", "505px"]) {
          document.body.style.width = width;
          dispatchEvent(new Event("resize"));
        }
      });
      await frames(page, 5);
      expect(await own(), "a size that comes back").toBe(counted);
    });
  });

  test(`at density ${density}, no picture is empty or drawn twice at the start, in a move or in a resize, and the canvas keeps its pixels when nothing changes`, async () => {
    await onScreen(density, async (page) => {
      const pictures = await watchPictures(page);
      await openWith(page, PART);
      await add(page, { looks: [{ w: 4000, h: 4000, color: GREEN }] });
      const wrong = async (): Promise<Picture[]> =>
        (await pictures()).filter(({ middle, draws }) => middle !== 0xff00 || draws > 1);
      // The canvas is empty until the first drawing. The count comes after it, and must not empty it again.
      const start = await pictures();
      const first = start.findIndex(({ middle }) => middle !== -1);
      expect(start.length - first).toBeGreaterThan(3);
      expect(
        start.filter(({ middle, own }, i) => middle === -1 && (i > first || own !== start[0]?.own)),
        "at the start",
      ).toEqual([]);
      for (const left of ["41.3px", "41.7px", "42.3px", "41px"]) await give(page, { left });
      expect(await wrong(), "in a move").toEqual([]);
      await frames(page, 30);
      expect(new Set((await pictures()).map(({ own }) => own)).size, "when nothing changes").toBe(
        1,
      );
      await give(page, { width: "auto", height: "80vh" });
      await pictures();
      for (const width of [601, 612, 623, 635]) await resizeWindow(page, width, width - 100);
      expect(await wrong(), "in a resize of the window").toEqual([]);
    });
  });
}

for (const density of [...DENSITIES, 3]) {
  test(`at density ${density}, the canvas is sharp in a part of a page that grows, shrinks and moves`, async () => {
    await onScreen(density, async (page) => {
      await openWith(page, PART);
      await call(page, "chessboard");
      const seen: string[] = [];
      for (const [left, top, width, height] of [
        [41, 21, 200, 150],
        [41, 21, 201, 151],
        [41, 21, 202, 153],
        [41, 21, 201, 151],
        [42, 22, 201, 151],
        [43.3, 23.7, 201, 151],
        // gwen gives 202 by 151: the box is two pixels away from it at 1.25, 1.5, 1.75 and 3.
        [51, 31, 201.5, 150.5],
        [51.1, 31.1, 201.45, 150.45],
      ]) {
        const css = {
          left: `${left}px`,
          top: `${top}px`,
          width: `${width}px`,
          height: `${height}px`,
        };
        await give(page, css);
        const wrong = await count(page, "blurred");
        if (wrong > 0) seen.push(`${left} ${top} ${width} ${height}: ${wrong}`);
      }
      expect(seen).toEqual([]);
    });
  });
}

test("at density 1, a page with no CSS at all has no scroll bar, and the canvas is sharp with the size that gwen gives", async () => {
  await onScreen(1, async (page) => {
    await openWith(page, "");
    expect(await scrollBar(page), "a scroll bar takes a part of a box").toBeGreaterThan(0);
    await call(page, "chessboard");
    for (const [width, height] of [
      [403, 303],
      [404, 302],
      [1001, 701],
    ] as const) {
      await resizeWindow(page, width, height);
      const seen = await page.locator("canvas").evaluate((canvas: HTMLCanvasElement) => ({
        // Without the 8 pixels of margin that the browser puts on each side of `body`.
        room: [innerWidth - 16, innerHeight - 16],
        box: [canvas.offsetWidth, canvas.offsetHeight],
        own: [canvas.width, canvas.height],
        bars: [
          innerWidth - document.documentElement.clientWidth,
          innerHeight - document.documentElement.clientHeight,
        ],
      }));
      const size = [width - 16, height - 16];
      expect(seen).toEqual({ room: size, box: size, own: size, bars: [0, 0] });
      expect(await count(page, "blurred"), `${width} by ${height}`).toBe(0);
    }
  });
});

for (const density of [1, 1.25, 1.5]) {
  test(`at density ${density}, an actor that moves from the start is seen where gwen puts it, also while the page moves the game`, async () => {
    await onScreen(density, async (page) => {
      const pictures = await watchPictures(page);
      await openWith(page, PART);
      await add(page, { at: [-200, 0], speed: 300, looks: [{ w: 40, h: 20, color: BLUE }] });
      await pictures();
      await page.evaluate(async () => {
        for (let i = 0; i < 60; i += 1) {
          await new Promise(requestAnimationFrame);
          document.body.style.left = `${[41, 41.3, 41.7, 42.3][i % 4]}px`;
        }
      });
      const seen = await pictures();
      expect(seen.length).toBeGreaterThan(50);
      // The number of pixels changed on the way: it is the moment where a picture can be wrong.
      if (density !== 1) expect(new Set(seen.map(({ own }) => own)).size).toBeGreaterThan(1);
      expect(seen.filter(({ off }) => Math.abs(off) > 1.5)).toEqual([]);
    });
  });
}

test("with a browser that does not count the pixels of a box, the game runs with the rounded size", async () => {
  await onScreen(1.25, async (page) => {
    await page.addInitScript(() => {
      // As Safari: no such size in an entry, and `observe` refuses that box.
      Reflect.deleteProperty(ResizeObserverEntry.prototype, "devicePixelContentBoxSize");
      const { observe } = ResizeObserver.prototype;
      ResizeObserver.prototype.observe = function refuse(target, options) {
        if (options?.box === "device-pixel-content-box") throw new TypeError("no such box");
        observe.call(this, target, options);
      };
    });
    await openWith(page, PART);
    await add(page, { looks: [{ w: 4000, h: 4000, color: GREEN }] });
    expect(await count(page, "uncovered")).toBe(0);
    const own = await page
      .locator("canvas")
      .evaluate((canvas: HTMLCanvasElement) => [canvas.width, canvas.height]);
    expect(own).toEqual([631, 376]);
  });
});

test("the zoom of the browser changes the density during the game: the canvas stays sharp, and no picture is empty", async () => {
  // Only an extension can ask for a zoom, and only the whole Chromium runs one.
  const folder = await mkdtemp(path.join(tmpdir(), "gwen-zoom-"));
  const manifest = {
    manifest_version: 3,
    name: "zoom",
    version: "1",
    background: { service_worker: "worker.js" },
    host_permissions: ["<all_urls>"],
  };
  await writeFile(path.join(folder, "manifest.json"), JSON.stringify(manifest));
  await writeFile(path.join(folder, "worker.js"), "");
  const context = await chromium.launchPersistentContext("", {
    channel: "chromium",
    viewport: null,
    args: [...WEBGL, `--disable-extensions-except=${folder}`, `--load-extension=${folder}`],
  });
  try {
    const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
    const page = await context.newPage();
    const pictures = await watchPictures(page);
    await openWith(page, PART);
    await call(page, "chessboard");
    await pictures();
    // Playwright makes its picture smaller by the zoom.
    const session = await context.newCDPSession(page);
    const wrong: string[] = [];
    for (const ratio of [1.25, 1.1, 1.5, 1.75, 2, 1]) {
      await worker.evaluate(`chrome.tabs.query({ active: true })
        .then((tabs) => Promise.all(tabs.map((tab) => chrome.tabs.setZoom(tab.id, ${ratio}))))`);
      await page.waitForFunction((asked) => Math.abs(devicePixelRatio - asked) < 0.01, ratio);
      await frames(page, 5);
      const { data } = await session.send("Page.captureScreenshot");
      const found = await count(page, "blurred", data);
      if (found > 0) wrong.push(`${ratio}: ${found}`);
      const empty = (await pictures()).filter(({ middle }) => middle === -1).length;
      if (empty > 0) wrong.push(`${ratio}: ${empty} empty pictures`);
    }
    expect(wrong).toEqual([]);
  } finally {
    await context.close();
    await rm(folder, { recursive: true });
  }
});
