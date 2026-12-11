import { defineConfig } from "vitest/config";
import { engineEntryAliases } from "@gwenjs/vite";

/** Inline projects do not inherit the root config: each one takes the #gwen entry aliases. */
const resolve = { alias: engineEntryAliases() };

const shared = {
  environment: "node" as const,
  globals: false,
  include: ["tests/**/*.test.ts"],
  exclude: ["tests/**/*.wasm.test.ts", "tests/bundle-size.test.ts"],
  // Vite loads renderer-core, so the aliases apply to a #gwen id in its built file.
  server: { deps: { inline: ["@gwenjs/renderer-core"] } },
};

export default defineConfig({
  test: {
    projects: [
      {
        resolve,
        define: { __GWEN_DEV__: "true" },
        test: {
          name: "dev",
          ...shared,
          typecheck: { enabled: true, include: ["tests/types/**/*.test-d.ts"], tsconfig: "tsconfig.test.json" },
        },
      },
      { resolve, define: { __GWEN_DEV__: "false" }, test: { name: "prod", ...shared } },
      {
        resolve,
        test: {
          name: "bundle",
          environment: "node" as const,
          globals: false,
          include: ["tests/bundle-size.test.ts"],
          testTimeout: 60_000,
        },
      },
    ],
  },
});
