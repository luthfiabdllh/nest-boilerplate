import { Injectable } from '@nestjs/common';
import { Outbox, type NewOutboxMessage } from '@nestjs/outbox';
import { TransactionHost } from '@nestjs-cls/transactional';
import type { DomainEvent } from '@shared/domain/domain-event.js';
import type { IntegrationEvent } from '@shared/contracts/integration-event.js';
import { RequestContext } from '../context/request-context.js';
import type { PrismaTransactionalAdapter } from '../database/database.module.js';

/**
 * Writes domain events to the transactional outbox, in the transaction that
 * is persisting the aggregate. Call it from repositories after the write:
 *
 * ```ts
 * await this.events.publish(user.pullEvents());
 * ```
 *
 * The relay publishes them after commit; on rollback they are never sent.
 */
@Injectable()
export class OutboxEventPublisher {
  constructor(
    private readonly outbox: Outbox,
    private readonly txHost: TransactionHost<PrismaTransactionalAdapter>,
    private readonly context: RequestContext,
  ) {}

  async publish(events: readonly DomainEvent[]): Promise<void> {
    if (events.length === 0) return;
    if (!this.txHost.isTransactionActive()) {
      throw new Error(
        'Domain events must be published inside a transaction: mark the command handler @Transactional().',
      );
    }

    const metadata = {
      actorId: this.context.actorId,
      requestId: this.context.requestId,
      ip: this.context.ip,
      userAgent: this.context.userAgent,
    };

    const messages: NewOutboxMessage<IntegrationEvent>[] = events.map((event) => ({
      id: event.eventId,
      topic: event.type,
      // Events of one aggregate are delivered in the order they were recorded.
      key: event.aggregateId,
      payload: {
        eventId: event.eventId,
        type: event.type,
        aggregateId: event.aggregateId,
        occurredAt: event.occurredAt.toISOString(),
        payload: event.payload,
        metadata,
      },
    }));

    await this.outbox.add(this.txHost.tx, messages);
  }
}
