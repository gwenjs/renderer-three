import { defineConfig } from "vitepress";

export default defineConfig({
  title: "@gwenjs/renderer-three",
  description: "Three.js renderer plugin for GWEN",
  base: "/renderer-three/",
  locales: {
    root: {
      label: "English",
      lang: "en",
      themeConfig: {
        sidebar: [
          {
            text: "Guide",
            items: [
              { text: "Getting started", link: "/getting-started" },
              { text: "Poses", link: "/guide/poses" },
              { text: "Canvas and lifecycle", link: "/guide/lifecycle" },
            ],
          },
          {
            text: "Reference",
            items: [
              { text: "API", link: "/api/" },
              { text: "Errors", link: "/api/errors" },
            ],
          },
        ],
      },
    },
    fr: { label: "Francais", lang: "fr", link: "/fr/" },
  },
});
