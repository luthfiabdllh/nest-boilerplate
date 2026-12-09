import { Global, Module } from '@nestjs/common';
import type { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { PrismaService } from './prisma.service.js';

/**
 * Adapter type for `TransactionHost`. Repositories use:
 *
 * ```ts
 * constructor(private readonly txHost: TransactionHost<PrismaTransactionalAdapter>) {}
 * // inside a method:
 * await this.txHost.tx.user.update(...)
 * ```
 *
 * `txHost.tx` is the transaction client inside `@Transactional()`, and the
 * plain Prisma client outside of it.
 */
export type PrismaTransactionalAdapter = TransactionalAdapterPrisma<PrismaService>;

@Global()
@Module({
  providers: [PrismaService],
  exports: [PrismaService],
})
export class DatabaseModule {}
