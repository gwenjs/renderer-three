/** A size in pixels of the screen. */
export type PixelSize = readonly [width: number, height: number];

const PIXELS = { box: "device-pixel-content-box" } as const;

/** How many pixels of the screen the box of the canvas takes, as the browser counts them. */
export interface PixelCounter {
  /** Forget the count: the box is about to change. The next `take` asks again. */
  forget(): void;
  /** The last count that nobody took, or nothing. To call just before a drawing. */
  take(): PixelSize | undefined;
  /** Stop for good. */
  end(): void;
}

/**
 * Count the pixels of `canvas`. At a density like 1.25, the browser puts each side of the box on a pixel:
 * a box of 482.5 pixels takes 482 or 483 of them, by its place in the page. With another number in the
 * canvas, the picture is scaled, so it is blurred. Safari does not tell the count: there is none.
 */
export function countPixels(canvas: HTMLCanvasElement): PixelCounter {
  let counted: PixelSize | undefined;
  let asks = true;
  let observer: ResizeObserver | undefined;
  if ("devicePixelContentBoxSize" in (globalThis.ResizeObserverEntry?.prototype ?? {})) {
    // It answers after the picture of the frame. Nothing is drawn here: gwen puts an actor between its
    // two last steps during `engine:render` only, so drawn now, it would be at another place.
    observer = new ResizeObserver(([entry]) => {
      const size = entry?.devicePixelContentBoxSize[0];
      if (size) counted = [size.inlineSize, size.blockSize];
    });
  }
  return {
    forget() {
      counted = undefined;
      // A box that changes, then comes back before the next picture, is not told again otherwise.
      observer?.unobserve(canvas);
      asks = true;
    },
    take() {
      // Not in `forget`: gwen can give a size in a `ResizeObserver`, where the browser then tells an error.
      if (asks) observer?.observe(canvas, PIXELS);
      asks = false;
      const size = counted;
      counted = undefined;
      return size;
    },
    end: () => observer?.disconnect(),
  };
}

/**
 * True when `counted` is the box of a game of `size`. gwen gives whole CSS pixels, so the box can be half a
 * CSS pixel away, and each side goes on a pixel of the screen: less than one more, and a half for the rounding.
 * Further, the page stretches a game that has its own size, or a tool imitates another density.
 */
export function isBoxOf(counted: PixelSize, size: PixelSize, density: number): boolean {
  const most = density / 2 + 1.5;
  return Math.abs(counted[0] - size[0]) < most && Math.abs(counted[1] - size[1]) < most;
}

/** The pixel where a viewport ends: the last one of the canvas for the viewport that ends with the game. */
export const endOf = (side: number, game: number, last: number): number =>
  side === game ? last : side;
