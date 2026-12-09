import { defineConfig } from 'vitest/config';

// Unit tests: domain, handlers (with in-memory fakes) and pure helpers.
// No database, no network.
export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['src/**/*.spec.ts'],
    setupFiles: ['./test/setup/unit.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: [
        'src/**/*.spec.ts',
        'src/**/*.int-spec.ts',
        'src/**/testing/**',
        'src/generated/**',
        'src/main.ts',
      ],
    },
  },
});
