import { defineConfig } from "@gwenjs/app";
import rendererThree from "@gwenjs/renderer-three/module";

export default defineConfig({ mainScene: "garage", modules: [rendererThree()] });
