import path from "node:path";

import { defineConfig } from "vitest/config";

export default defineConfig({
  // The same "@/" alias as tsconfig.json, for tests that import API routes.
  resolve: {
    alias: { "@": path.resolve(__dirname) },
  },
  test: {
    environment: "node",
    globals: true,
  },
});
