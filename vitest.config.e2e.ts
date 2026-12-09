import { defineConfig } from 'vitest/config';

// E2E tests: the full app over HTTP (Fastify `inject`) against a real
// PostgreSQL (`docker compose up -d postgres-test`).
export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['test/**/*.e2e-spec.ts'],
    globalSetup: ['./test/setup/global-db.ts'],
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
