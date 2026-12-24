import { resolve } from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@poe2/engine": resolve(import.meta.dirname, "packages/engine/src/index.ts"),
      "@poe2/parser": resolve(import.meta.dirname, "packages/parser/src/index.ts"),
    },
  },
  test: {
    environment: "node",
    include: ["packages/*/test/**/*.test.ts"],
    testTimeout: 30_000,
  },
});
