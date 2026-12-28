import { defineConfig } from "@gwenjs/app";
import rendererThree from "@gwenjs/renderer-three/module";

export default defineConfig({ mainScene: "crowd", modules: [rendererThree()] });
