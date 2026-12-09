import { Inject, Injectable } from '@nestjs/common';
import { OnOutboxMessage, type OutboxHandlerContext } from '@nestjs/outbox';
import { OutboxConsumerTransaction } from '@core/outbox/outbox-consumer-transaction.js';
import type { IntegrationEvent } from '@shared/contracts/integration-event.js';
import { AUDITED_TOPICS, toAuditEntry } from '../application/audit-entry.js';
import { AUDIT_LOG_STORE, type AuditLogStore } from '../application/ports/audit-log.store.js';

/**
 * Writes every audited domain event to the audit trail, exactly once: the
 * inbox record and the audit row commit in the same transaction.
 */
@Injectable()
export class AuditLogConsumer {
  constructor(
    private readonly consumerTx: OutboxConsumerTransaction,
    @Inject(AUDIT_LOG_STORE) private readonly store: AuditLogStore,
  ) {}

  @OnOutboxMessage(Object.keys(AUDITED_TOPICS), { consumer: 'audit-log' })
  async record(event: IntegrationEvent, ctx: OutboxHandlerContext): Promise<void> {
    await this.consumerTx.processOnce(ctx, () => this.store.record(toAuditEntry(event)));
  }
}
