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
              { text: "2D game on three.js", link: "/guide/2d-game" },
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
    fr: {
      label: "Français",
      lang: "fr",
      link: "/fr/",
      themeConfig: {
        sidebar: [
          {
            text: "Guide",
            items: [
              { text: "Démarrage", link: "/fr/getting-started" },
              { text: "Jeu 2D sur three.js", link: "/fr/guide/2d-game" },
              { text: "Poses", link: "/fr/guide/poses" },
              { text: "Canvas et cycle de vie", link: "/fr/guide/lifecycle" },
            ],
          },
          {
            text: "Référence",
            items: [
              { text: "API", link: "/fr/api/" },
              { text: "Erreurs", link: "/fr/api/errors" },
            ],
          },
        ],
      },
    },
  },
});
