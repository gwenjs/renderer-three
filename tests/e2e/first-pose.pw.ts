/** A new mesh is never drawn away from its actor (#23). Real build, real Chromium, picture by picture. */
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import type { RangeLab } from "../../fixtures/app-3d-range/src/plugins/lab.js";

declare global {
  interface Window {
    rangeLab?: RangeLab;
    /** Show one picture `ms` later: one round of the waiting `requestAnimationFrame` callbacks. */
    showPicture?: (ms: number) => Promise<void>;
  }
}

/** The display clock belongs to the test: no picture and no time between two `showPicture`. */
async function ownTheClock(page: Page): Promise<void> {
  await page.addInitScript(() => {
    let now = 1000;
    let last = 0;
    const waiting = new Map<number, FrameRequestCallback>();
    performance.now = () => now;
    window.requestAnimationFrame = (callback) => {
      last += 1;
      waiting.set(last, callback);
      return last;
    };
    window.cancelAnimationFrame = (id) => void waiting.delete(id);
    window.showPicture = async (ms) => {
      now += ms;
      if (window.rangeLab !== undefined) window.rangeLab.picture += 1;
      const due = [...waiting.values()];
      waiting.clear();
      for (const callback of due) callback(now);
      // The engine asks for its next picture at the end of an async frame.
      while (waiting.size === 0) await new Promise((done) => setTimeout(done, 0));
    };
  });
}

/** For each kind, where each of its meshes was drawn: `[pictures since it was made, "x,y,z"]`. */
async function play(page: Page, url: string, hz: number, spawns: number) {
  await ownTheClock(page);
  await page.goto(url);
  // Not the default polling: it waits on the `requestAnimationFrame` that the test holds.
  await page.waitForFunction(() => window.rangeLab !== undefined, null, { polling: 50 });
  return page.evaluate(
    async ({ ms, count }) => {
      const lab = window.rangeLab;
      const show = async (pictures: number): Promise<void> => {
        for (let i = 0; i < pictures; i += 1) await window.showPicture?.(ms);
      };
      if (lab === undefined) return [];
      for (let i = 0; i < 400 && lab.shots.length === 0; i += 1) await show(1);
      await show(20);
      // 20 + i pictures apart, so at 144 Hz a spawn falls at each place between two fixed steps.
      for (let i = 0; i < count; i += 1) {
        lab.shoot = true;
        await show(20 + i);
      }
      const hidden = lab.shots.filter((shot) => shot.kind === "ghost");
      const early = hidden.reduce((sum, shot) => sum + shot.draws.length, 0);
      for (const shot of hidden) shot.mesh.visible = true;
      await show(1);
      return lab.shots.map(({ kind, born, draws }) => ({
        kind,
        early: kind === "ghost" ? early : 0,
        first: draws[0] === undefined ? -1 : draws[0][0] - born,
        places: [...new Set(draws.map(([, at]) => at))],
      }));
    },
    { ms: 1000 / hz, count: spawns },
  );
}

for (const { physicsHz, url } of [
  { physicsHz: 60, url: "http://127.0.0.1:4181/" },
  { physicsHz: 0, url: "http://127.0.0.1:4182/" },
]) {
  for (const hz of [60, 144]) {
    test(`${hz} Hz, physicsHz ${physicsHz}: every new mesh is drawn at the place of its actor only`, async ({
      page,
    }) => {
      const problems: string[] = [];
      page.on("pageerror", (error) => problems.push(error.message));
      const shots = await play(page, url, hz, 5);
      const of = (kind: string) => shots.filter((shot) => shot.kind === kind);
      const placesOf = (kind: string) => of(kind).map((shot) => shot.places);
      const five = <T>(value: T): T[] => Array.from({ length: 5 }, () => value);
      expect
        .soft({ at: placesOf("at"), body: placesOf("body"), pooled: placesOf("pooled") })
        .toEqual({ at: five(["3,2,1"]), body: five(["3,2,1"]), pooled: five(["3,2,1"]) });
      expect.soft(placesOf("flat")).toEqual(five(["3,2,0"]));
      // As before: no node of the kind the pose reads, a function pose, the first scene.
      const at = (places: string[]) => ({ early: 0, first: 0, places });
      expect.soft(of("bare")).toEqual(five({ kind: "bare", ...at(["0,0,0"]) }));
      expect.soft(of("custom")).toEqual(five({ kind: "custom", ...at(["3,2,1"]) }));
      // Made before the first picture, so drawn from the next one: the first.
      expect.soft(of("opening")).toEqual([{ kind: "opening", ...at(["3,2,1"]), first: 1 }]);
      // Hidden by the game: 0 draws, then at its place once the game shows it.
      expect
        .soft(of("ghost").map(({ early, places }) => ({ early, places })))
        .toEqual(five({ early: 0, places: ["3,2,1"] }));
      expect(problems).toEqual([]);
    });
  }
}
