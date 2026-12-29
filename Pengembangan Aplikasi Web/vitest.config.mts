import { defineConfig } from "vitest/config";
import { loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tsconfigPaths from "vite-tsconfig-paths";

export default defineConfig(({ mode }) => ({
  plugins: [tsconfigPaths(), react()],
  test: {
    coverage: {
      provider: "v8",
      include: [
        "src/lib/skema.ts",
        "src/lib/otorisasi.ts",
        "src/lib/layanan/item.ts",
        "src/app/dasbor/actions.ts",
      ],
      exclude: ["src/lib/prisma.ts", "src/lib/auth.ts"],
      reporter: ["text", "html"],
      thresholds: { lines: 70, branches: 60 },
    },
    projects: [
      {
        test: {
          name: "unit",
          include: ["src/{lib,app,components}/**/*.test.{ts,tsx}"],
        },
      },
      {
        test: {
          name: "integrasi",
          include: ["tests/**/*.test.ts"],
          env: loadEnv(mode, process.cwd(), ""),
          setupFiles: ["./tests/setup-integrasi.ts"],
          fileParallelism: false,
          unstubGlobals: true,
        },
      },
    ],
  },
}));
