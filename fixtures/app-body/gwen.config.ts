import { defineConfig } from "@gwenjs/app";
import rendererThree from "@gwenjs/renderer-three/module";
import rendererHtml from "@gwenjs/renderer-html/module";

export default defineConfig({
  mainScene: "pair",
  modules: [rendererThree(), rendererHtml()],
  contracts: { visual: "@gwenjs/renderer-three" },
});
