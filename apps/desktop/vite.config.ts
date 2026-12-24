import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

const rootDir = dirname(fileURLToPath(import.meta.url));
const engineEntry = resolve(rootDir, "../../packages/engine/src/index.ts");
const parserEntry = resolve(rootDir, "../../packages/parser/src/index.ts");

function resolveEngineTsImports(): Plugin {
  return {
    name: "resolve-engine-ts-imports",
    enforce: "pre",
    resolveId(source, importer) {
      if (!importer || !source.startsWith(".") || !source.endsWith(".js")) {
        return null;
      }
      const candidate = resolve(dirname(importer), source.replace(/\.js$/, ".ts"));
      return existsSync(candidate) ? candidate : null;
    },
  };
}

export default defineConfig({
  plugins: [resolveEngineTsImports(), react()],
  resolve: {
    alias: {
      "@poe2/engine": engineEntry,
      "@poe2/parser": parserEntry,
    },
  },
  server: {
    host: "127.0.0.1",
    port: 5173,
  },
});
