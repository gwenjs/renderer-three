import { defineConfig } from "@gwenjs/app";
import rendererThree from "@gwenjs/renderer-three/module";

export default defineConfig({ mainScene: "level", modules: [rendererThree()] });
