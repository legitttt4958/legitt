import { defineConfig } from "vitest/config";
export default defineConfig({ test: { include: ["testes/**/*.test.ts", "src/**/*.test.ts"], testTimeout: 60_000, hookTimeout: 240_000, fileParallelism: false } });
