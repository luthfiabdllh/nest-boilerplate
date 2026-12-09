import { defineConfig } from 'vitest/config';

// Integration tests: Prisma repositories and infrastructure against a real
// PostgreSQL (`docker compose up -d postgres-test`).
export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['src/**/*.int-spec.ts'],
    globalSetup: ['./test/setup/global-db.ts'],
    passWithNoTests: true,
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
