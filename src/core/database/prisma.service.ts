import { Injectable, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@generated/prisma/client.js';
import { AppConfig } from '../config/config.module.js';

/**
 * The single Prisma client of the app.
 *
 * Repositories should NOT inject this directly for writes — inject
 * `TransactionHost<PrismaTransactionalAdapter>` (see `database.module.ts`) so
 * they join the transaction opened by `@Transactional()`.
 */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  constructor(config: AppConfig) {
    super({
      adapter: new PrismaPg({ connectionString: config.get('DATABASE_URL', { infer: true }) }),
    });
  }

  async onModuleInit(): Promise<void> {
    await this.$connect();
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
