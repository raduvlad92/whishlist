import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    projects: [
      { test: { name: "unit", include: ["tests/unit/**/*.test.ts"] } },
      {
        test: {
          name: "functions",
          include: ["tests/functions/**/*.test.ts"],
          environment: "edge-runtime",
        },
      },
      // Needs a running backend. Use `npm run test:race`.
      { test: { name: "race", include: ["tests/race/**/*.test.ts"], testTimeout: 60_000 } },
    ],
  },
});
