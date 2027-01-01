import { resolve } from "node:path";
import { defineConfig } from "vite";
import dts from "vite-plugin-dts";
import { engineEntryAliases } from "@gwenjs/vite";

export default defineConfig({
  plugins: [
    dts({
      include: ["src"],
      outDir: "dist",
      rollupTypes: false,
      entryRoot: "src",
      pathsToAliases: false,
      clearPureImport: false,
    }),
  ],
  resolve: { alias: engineEntryAliases() },
  build: {
    lib: {
      entry: {
        backdrop: resolve(import.meta.dirname, "src/backdrop.ts"),
        index: resolve(import.meta.dirname, "src/index.ts"),
        module: resolve(import.meta.dirname, "src/module.ts"),
        three: resolve(import.meta.dirname, "src/three.ts"),
        visual: resolve(import.meta.dirname, "src/visual.ts"),
      },
      formats: ["es"],
      fileName: (_format, entryName) => `${entryName}.js`,
    },
    rollupOptions: {
      external: [/^@gwenjs\//, /^three(\/|$)/],
    },
  },
});
