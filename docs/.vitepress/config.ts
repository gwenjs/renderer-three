import { defineConfig } from "vitepress";

export default defineConfig({
  title: "@gwenjs/renderer-three",
  description: "Three.js renderer plugin for GWEN",
  base: "/renderer-three/",
  locales: {
    root: { label: "English", lang: "en" },
    fr: { label: "Francais", lang: "fr", link: "/fr/" },
  },
});
