/** Drives the game of `fixtures/app-2d-boxes` from a Playwright spec. */
import type { Page } from "@playwright/test";
import type { BoardLab, PieceProps } from "../../fixtures/app-2d-boxes/src/plugins/lab.js";
import { frames } from "./screen.js";

/** The colour of the empty board. */
export const BACK = "#202020";

/** Call one function of the lab on the page, then let the game draw. */
export async function call<K extends keyof BoardLab>(
  page: Page,
  name: K,
  ...args: Parameters<BoardLab[K]>
): Promise<Awaited<ReturnType<BoardLab[K]>>> {
  const result = await page.evaluate(
    async ([key, values]) => {
      const run: unknown = window.boardLab?.[key];
      if (typeof run !== "function") throw new Error(`no ${key}`);
      return run(...values);
    },
    [name, args] as const,
  );
  await frames(page);
  return result;
}

/** Make one actor. */
export const add = (page: Page, props: Partial<PieceProps>): Promise<number> =>
  call(page, "add", { at: [0, 0], looks: [], ...props });
