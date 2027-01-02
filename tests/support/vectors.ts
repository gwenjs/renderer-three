/** An SVG on the screen, compared with what the browser draws alone. */
import type { Page } from "@playwright/test";

/** Two parts side by side: shapes on white, one of them thin and on the edge, then one red square. */
export const drawing = (w: number, h: number): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 40 20" preserveAspectRatio="none">` +
  `<rect width="20" height="20" fill="#fff"/><path d="M0 0h10v10H0zM12 2h6v1h-6zM0 12h.25v4H0z"/><circle cx="10" cy="15" r="4" fill="#00f"/>` +
  `<rect x="20" width="20" height="20" fill="#f00"/></svg>`;

/** One copy of a part of the file, drawn by the browser alone on a canvas: `scale` pixels for one of the file. */
interface Wanted {
  readonly url?: string;
  readonly scale: number;
  readonly part?: readonly [x: number, y: number, w: number, h: number];
  readonly across?: number;
  readonly at?: readonly [x: number, y: number];
}

/** How many pixels of the screen are not those of the file, out of all the pixels of its place. */
export async function wrong(
  page: Page,
  { url = "/art/40x20.svg", scale, part = [0, 0, 40, 20], across = 1, at = [0, 0] }: Wanted,
): Promise<number> {
  const shot = (await page.screenshot()).toString("base64");
  return page.evaluate(
    async ({ data, url, scale, part: [x, y, w, h], across, at }) => {
      const load = async (src: string): Promise<HTMLImageElement> => {
        const image = new Image();
        image.src = src;
        await image.decode();
        return image;
      };
      const [screen, file] = [await load(`data:image/png;base64,${data}`), await load(url)];
      const board = (width: number, height: number): OffscreenCanvasRenderingContext2D => {
        const context = new OffscreenCanvas(width, height).getContext("2d");
        if (context === null) throw new Error("no 2D context");
        return context;
      };
      const whole = board(file.naturalWidth * scale, file.naturalHeight * scale);
      whole.drawImage(file, 0, 0, whole.canvas.width, whole.canvas.height);
      const [cw, ch] = [w * scale, h * scale];
      const wanted = board(cw * across, ch);
      for (let i = 0; i < across; i += 1)
        wanted.drawImage(whole.canvas, x * scale, y * scale, cw, ch, i * cw, 0, cw, ch);
      const seen = board(cw * across, ch);
      const left = screen.naturalWidth / 2 + at[0] * devicePixelRatio - (cw * across) / 2;
      const top = screen.naturalHeight / 2 + at[1] * devicePixelRatio - ch / 2;
      seen.drawImage(screen, -left, -top);
      const a = wanted.getImageData(0, 0, cw * across, ch).data;
      const b = seen.getImageData(0, 0, cw * across, ch).data;
      let bad = 0;
      for (let i = 0; i < a.length; i += 4) {
        if ([0, 1, 2].some((c) => Math.abs((a[i + c] ?? 0) - (b[i + c] ?? 0)) > 32)) bad += 1;
      }
      return bad;
    },
    { data: shot, url, scale, part, across, at },
  );
}

/** How many pixels of the screen take something of the red part. */
export async function reds(page: Page): Promise<number> {
  const shot = (await page.screenshot()).toString("base64");
  return page.evaluate(async (data) => {
    const image = new Image();
    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    const context = new OffscreenCanvas(image.width, image.height).getContext("2d");
    context?.drawImage(image, 0, 0);
    const pixels = context?.getImageData(0, 0, image.width, image.height).data ?? [];
    let count = 0;
    for (let i = 0; i < pixels.length; i += 4)
      if ((pixels[i] ?? 0) > (pixels[i + 1] ?? 0) + 24) count += 1;
    return count;
  }, shot);
}
