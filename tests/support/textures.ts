import type { Page } from "@playwright/test";

/** A texture that the page made: its levels, the size of the first one, and the picture it was made in. */
export interface Made {
  readonly levels: number;
  readonly w: number;
  readonly h: number;
  readonly frame: number;
}

declare global {
  interface Window {
    textures?: { readonly made: Made[]; readonly live: Map<WebGLTexture, Made>; canvases: number };
  }
}

/** Watch the textures and the canvases that the page makes. Before the game starts. */
export async function watchTextures(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const seen: NonNullable<Window["textures"]> = { made: [], live: new Map(), canvases: 0 };
    window.textures = seen;
    let frame = 0;
    const count = (): void => {
      frame += 1;
      requestAnimationFrame(count);
    };
    requestAnimationFrame(count);
    const proto = WebGL2RenderingContext.prototype;
    const { texStorage2D, deleteTexture } = proto;
    proto.texStorage2D = function (target, levels, format, w, h) {
      texStorage2D.call(this, target, levels, format, w, h);
      const made = { levels, w, h, frame };
      seen.made.push(made);
      const texture: unknown = this.getParameter(this.TEXTURE_BINDING_2D);
      if (target === this.TEXTURE_2D && texture instanceof WebGLTexture)
        seen.live.set(texture, made);
    };
    proto.deleteTexture = function (texture) {
      if (texture !== null) seen.live.delete(texture);
      deleteTexture.call(this, texture);
    };
    const make = document.createElement.bind(document);
    Object.defineProperty(document, "createElement", {
      value: (name: string, options?: ElementCreationOptions) => {
        if (name === "canvas") seen.canvases += 1;
        return make(name, options);
      },
    });
  });
}

/** The textures of the page that are alive, and larger than one pixel: three.js has some of its own. */
export const textures = (page: Page): Promise<Made[]> =>
  page.evaluate(() => [...(window.textures?.live.values() ?? [])].filter(({ w }) => w > 1));
