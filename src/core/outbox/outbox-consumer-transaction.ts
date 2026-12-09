import { Injectable } from '@nestjs/common';
import type { OutboxHandlerContext } from '@nestjs/outbox';
import { TransactionHost } from '@nestjs-cls/transactional';
import { ClsService } from 'nestjs-cls';
import type { PrismaTransactionalAdapter } from '../database/database.module.js';
import { withSpan } from '../observability/tracing.js';

/**
 * Exactly-once database effects for outbox consumers.
 *
 * Consumers run outside any request, so there is no CLS context and no open
 * transaction. `processOnce` opens both, records the message in the
 * consumer's inbox and runs `work` in the same transaction — a redelivered
 * message is skipped, and repositories using `txHost.tx` join the transaction.
 *
 * ```ts
 * @OnOutboxMessage(UserEvents.created, { consumer: 'audit-log' })
 * onUserCreated(event: IntegrationEvent<UserCreatedPayload>, ctx: OutboxHandlerContext) {
 *   return this.consumerTx.processOnce(ctx, () => this.repo.insert(...));
 * }
 * ```
 *
 * Side effects outside the database (emails, HTTP calls) can't be undone by a
 * rollback: make those idempotent instead (the default inbox skips messages
 * that already succeeded).
 */
@Injectable()
export class OutboxConsumerTransaction {
  constructor(
    private readonly cls: ClsService,
    private readonly txHost: TransactionHost<PrismaTransactionalAdapter>,
  ) {}

  processOnce<T>(ctx: OutboxHandlerContext, work: () => Promise<T>): Promise<unknown> {
    return withSpan(`outbox ${ctx.consumer}`, outboxSpanAttributes(ctx), () =>
      this.cls.run(() =>
        this.txHost.withTransaction(async () => ctx.processInTransaction(this.txHost.tx, work)),
      ),
    );
  }
}

/** Span attributes describing an outbox delivery. */
export function outboxSpanAttributes(ctx: OutboxHandlerContext) {
  return {
    'outbox.consumer': ctx.consumer,
    'outbox.topic': ctx.message.topic,
    'outbox.message_id': ctx.message.id,
    'outbox.attempt': ctx.attempt,
  };
}
