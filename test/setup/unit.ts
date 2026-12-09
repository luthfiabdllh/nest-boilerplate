import { vi } from 'vitest';

/**
 * Unit tests run handlers without Nest or a database: `@Transactional()`
 * becomes a no-op (transactions are covered by integration tests).
 */
vi.mock('@nestjs-cls/transactional', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@nestjs-cls/transactional')>();
  return {
    ...actual,
    Transactional: () => (_target: object, _key: string | symbol, descriptor: PropertyDescriptor) =>
      descriptor,
  };
});
