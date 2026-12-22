import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: { "@": path.resolve(import.meta.dirname, ".") },
  },
  test: {
    // Globbed from this root, so the packages' tests are reached by path. No
    // other gate runs them, and scheduling holds the exposure-time formula every
    // JobMaker estimate rests on.
    include: [
      "lib/**/*.test.ts",
      "lib/**/*.test.tsx",
      "../../packages/scheduling/src/**/*.test.ts",
    ],
    environment: "node",
    setupFiles: [path.resolve(import.meta.dirname, "vitest.setup.ts")],
  },
});
