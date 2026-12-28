import type { VisualEntry } from "@gwenjs/schema";

export type { BoxLook, HexColor, VisualHandle, VisualStyle } from "@gwenjs/schema";

/** Draw a box of one colour at the actor being set up. */
export const useBox: VisualEntry["useBox"] = () => ({ set() {} });
