import type { INestApplicationContext } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { TransactionHost } from '@nestjs-cls/transactional';
import { ClsService } from 'nestjs-cls';
import { AppModule } from '../../src/app.module.js';
import type { PrismaTransactionalAdapter } from '../../src/core/database/database.module.js';

/**
 * The full application context without HTTP, for integration tests of
 * repositories and other adapters against the test database.
 */
export async function createTestContext(): Promise<INestApplicationContext> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  await moduleRef.init();
  return moduleRef;
}

/**
 * Runs `work` like a `@Transactional()` command handler would: inside a CLS
 * context and a transaction. A thrown error rolls the transaction back.
 */
export function inTransaction<T>(app: INestApplicationContext, work: () => Promise<T>): Promise<T> {
  const cls = app.get(ClsService);
  const txHost = app.get<TransactionHost<PrismaTransactionalAdapter>>(TransactionHost);
  return cls.run(() => txHost.withTransaction(work));
}
