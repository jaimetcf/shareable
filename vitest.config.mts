import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  resolve: {
    // Resolve the "@/*" alias from tsconfig.json (built into Vite 8).
    tsconfigPaths: true,
    alias: {
      // "server-only" throws unless imported under the react-server condition.
      // Point it at the package's own no-op entry so server modules can load.
      "server-only": fileURLToPath(
        new URL("./node_modules/server-only/empty.js", import.meta.url),
      ),
    },
  },
  test: {
    restoreMocks: true,
    unstubEnvs: true,
    projects: [
      {
        // Server code: needs node:crypto, Buffer and PGlite.
        extends: true,
        test: {
          name: "server",
          environment: "node",
          include: ["src/lib/**/*.test.ts", "src/app/**/*.test.ts"],
        },
      },
      {
        // Client components rendered with React Testing Library.
        extends: true,
        test: {
          name: "components",
          environment: "jsdom",
          include: ["src/components/**/*.test.tsx"],
          setupFiles: ["./src/test/setup-dom.ts"],
        },
      },
    ],
  },
});
