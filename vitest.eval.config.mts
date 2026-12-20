import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

/** The tricky-chat test set: real Claude calls, so it's kept apart from `npm test`. */
export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      "server-only": fileURLToPath(new URL("./src/test/empty.ts", import.meta.url)),
    },
  },
  test: { environment: "node", include: ["src/**/*.eval.ts"], testTimeout: 120_000 },
});
