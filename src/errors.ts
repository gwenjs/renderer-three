import { GwenError } from "@gwenjs/schema";

/** Error codes of the three.js renderer plugin. */
export const RendererThreeErrorCodes: {
  readonly WEBGL_UNAVAILABLE: "RENDERER_THREE:WEBGL_UNAVAILABLE";
  readonly NOT_MOUNTED: "RENDERER_THREE:NOT_MOUNTED";
  readonly OBJECT_ALREADY_ATTACHED: "RENDERER_THREE:OBJECT_ALREADY_ATTACHED";
} = {
  WEBGL_UNAVAILABLE: "RENDERER_THREE:WEBGL_UNAVAILABLE",
  NOT_MOUNTED: "RENDERER_THREE:NOT_MOUNTED",
  OBJECT_ALREADY_ATTACHED: "RENDERER_THREE:OBJECT_ALREADY_ATTACHED",
};

export type RendererThreeErrorCode =
  (typeof RendererThreeErrorCodes)[keyof typeof RendererThreeErrorCodes];

const HINTS: Record<RendererThreeErrorCode, string> = {
  "RENDERER_THREE:WEBGL_UNAVAILABLE":
    "Run in a browser with WebGL2, or pass createRenderer in the plugin options for a headless test.",
  "RENDERER_THREE:NOT_MOUNTED":
    "Read it while the engine runs with the plugin. If it does, the mount failed: see engine.errors.",
  "RENDERER_THREE:OBJECT_ALREADY_ATTACHED":
    "Attach one object per actor, or detach it from the other actor first.",
};

/** Base class of the errors of `@gwenjs/renderer-three`. */
export class GwenRendererThreeError extends GwenError {
  static readonly docsBase = "https://gwenjs.github.io/renderer-three";

  constructor(
    code: RendererThreeErrorCode,
    what: string,
    options?: { composable?: string; cause?: unknown },
  ) {
    super(code, what, {
      ...options,
      hint: __GWEN_DEV__ ? HINTS[code] : undefined,
    });
    this.name = "GwenRendererThreeError";
  }
}
