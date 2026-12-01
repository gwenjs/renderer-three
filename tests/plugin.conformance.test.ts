import { describePluginConformance } from "@gwenjs/plugin-conformance/vitest";

describePluginConformance({
  packageName: "@gwenjs/renderer-three",
  factories: [{ export: "ThreeRendererPlugin" }],
});
