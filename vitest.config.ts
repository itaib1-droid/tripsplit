import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Unit + property tests live under src/. The e2e/*.spec.ts files are
    // Playwright's and must never be collected by Vitest.
    include: ["src/**/*.{test,spec}.ts"],
    exclude: ["node_modules", "e2e", ".next", "dist"],
  },
});
