import { defineConfig } from "@gwenjs/app";
import { expectTypeOf, test } from "vitest";
import rendererThree from "../../src/module.js";

type Call = Parameters<typeof rendererThree>[0];

test("renderer-three options are the argument of the imported module value", () => {
  defineConfig({ modules: [rendererThree({ antialias: true, clearColor: 0x101820 })] });
  expectTypeOf<{ antialias: boolean }>().toExtend<Call>();
  // @ts-expect-error `antialiasing` is not a renderer-three option.
  defineConfig({ modules: [rendererThree({ antialiasing: true })] });
  // @ts-expect-error `antialias` is a boolean.
  defineConfig({ modules: [rendererThree({ antialias: "yes" })] });
});

test("a config has no top-level rendererThree section", () => {
  // @ts-expect-error the options reach the config through `rendererThree({ ... })` only.
  defineConfig({ modules: [rendererThree()], rendererThree: { antialias: true } });
});
