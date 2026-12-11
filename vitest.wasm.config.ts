import { defineConfig } from "vitest/config";
import { engineEntryAliases } from "@gwenjs/vite";

export default defineConfig({
  resolve: { alias: engineEntryAliases() },
  define: { __GWEN_DEV__: "true" },
  test: { environment: "node", globals: false, include: ["tests/**/*.wasm.test.ts"] },
});
