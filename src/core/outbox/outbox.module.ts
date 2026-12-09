import { Global, Module } from '@nestjs/common';
import { OutboxModule as NestOutboxModule, OutboxStorage } from '@nestjs/outbox';
import { fromPrisma, PostgresOutboxStore } from '@nestjs/outbox/postgres';
import { AppConfig } from '../config/config.module.js';
import { PrismaService } from '../database/prisma.service.js';
import { OutboxConsumerTransaction } from './outbox-consumer-transaction.js';
import { OutboxEventPublisher } from './outbox-event-publisher.js';
import { OutboxRetention } from './outbox-retention.js';

/**
 * Transactional outbox (ADR 0004) on PostgreSQL, schema `nest_outbox`.
 *
 * - Producers: repositories call `OutboxEventPublisher.publish()` inside the
 *   write transaction.
 * - Consumers: `@OnOutboxMessage(topic, { consumer })` methods on providers,
 *   delivered in-process by the relay (at least once; the inbox deduplicates).
 * - The store migrates its schema at startup outside production; in
 *   production the `migrate` step runs `npx @nestjs/outbox migrate`.
 */
@Global()
@Module({
  imports: [
    NestOutboxModule.forRootAsync({
      inject: [AppConfig],
      useFactory: (config: AppConfig) => ({
        relay: {
          enabled: config.get('OUTBOX_RELAY_ENABLED', { infer: true }),
          pollInterval: config.get('OUTBOX_POLL_INTERVAL_MS', { infer: true }),
        },
        retry: { attempts: config.get('OUTBOX_MAX_ATTEMPTS', { infer: true }) },
      }),
    }),
  ],
  providers: [
    {
      provide: PostgresOutboxStore,
      inject: [PrismaService, OutboxStorage],
      useFactory: (prisma: PrismaService, storage: OutboxStorage) =>
        new PostgresOutboxStore({ executor: fromPrisma(prisma) }, storage),
    },
    OutboxEventPublisher,
    OutboxConsumerTransaction,
    OutboxRetention,
  ],
  exports: [OutboxEventPublisher, OutboxConsumerTransaction],
})
export class OutboxModule {}
