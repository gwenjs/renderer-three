import { spawn } from "node:child_process";
import { once } from "node:events";
import { test as base } from "@playwright/test";

/** Start `Xvfb` on a free display. `name` comes once it is ready, and `stop` waits for its end. */
function startDisplay(): { readonly name: Promise<string>; stop(): Promise<void> } {
  const server = spawn("Xvfb", ["-displayfd", "1", "-nolisten", "tcp"], {
    stdio: ["ignore", "pipe", "pipe"],
  });
  const name = new Promise<string>((done, fail) => {
    let [said, number] = ["", ""];
    const failed = (why: string): void =>
      fail(new Error(`Xvfb did not start, so Firefox has no WebGL on Linux: ${why}\n${said}`));
    server.on("error", (error) => failed(error.message));
    server.on("exit", (code, signal) => failed(`it ended with ${code ?? signal}`));
    server.stderr.on("data", (chunk) => (said += String(chunk)));
    server.stdout.on("data", (chunk) => {
      number += String(chunk);
      if (number.includes("\n")) done(`:${number.trim()}`);
    });
  });
  const stop = async (): Promise<void> => {
    // No process id: it was never started.
    if (server.pid === undefined || server.exitCode !== null || server.signalCode !== null) return;
    const gone = once(server, "exit");
    server.kill();
    await gone;
  };
  return { name, stop };
}

/** `test` of Playwright. On Linux, a headless Firefox has WebGL only with an X display: it gets one here. */
export const test = base.extend({
  launchOptions: [
    async ({ launchOptions, browserName }, use) => {
      if (browserName !== "firefox" || process.platform !== "linux" || process.env["DISPLAY"]) {
        await use(launchOptions);
        return;
      }
      const display = startDisplay();
      try {
        await use({
          ...launchOptions,
          env: { ...process.env, DISPLAY: await display.name },
          firefoxUserPrefs: { "webgl.force-enabled": true },
        });
      } finally {
        await display.stop();
      }
    },
    { scope: "worker" },
  ],
});
