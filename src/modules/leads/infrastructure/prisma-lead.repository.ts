import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { RequestContext } from '@core/context/request-context.js';
import type { PrismaTransactionalAdapter } from '@core/database/database.module.js';
import { withoutDeleted } from '@core/database/soft-delete.js';
import { OutboxEventPublisher } from '@core/outbox/outbox-event-publisher.js';
import type { Lead as LeadRow } from '@generated/prisma/client.js';
import { ConcurrencyError } from '@shared/domain/domain-error.js';
import { Lead, type LeadUtm } from '../domain/lead.entity.js';
import type { LeadRepository } from '../domain/lead.repository.js';

/** Owns `leads.leads`. Soft-deleted rows are invisible; writes are version-checked. */
@Injectable()
export class PrismaLeadRepository implements LeadRepository {
  constructor(
    private readonly txHost: TransactionHost<PrismaTransactionalAdapter>,
    private readonly events: OutboxEventPublisher,
    private readonly context: RequestContext,
  ) {}

  async findById(id: string): Promise<Lead | null> {
    const row = await this.txHost.tx.lead.findFirst({ where: withoutDeleted({ id }) });
    return row ? toLead(row) : null;
  }

  async save(lead: Lead): Promise<void> {
    const actorId = this.context.actorId ?? null;
    const { utm, ...props } = lead.snapshot;
    if (lead.version === 0) {
      await this.txHost.tx.lead.create({
        data: { ...props, utm, id: lead.id, createdBy: actorId, updatedBy: actorId, version: 1 },
      });
      lead.markPersisted(1);
    } else {
      const { count } = await this.txHost.tx.lead.updateMany({
        where: withoutDeleted({ id: lead.id, version: lead.version }),
        data: {
          status: props.status,
          updatedAt: props.updatedAt,
          deletedAt: props.deletedAt,
          updatedBy: actorId,
          version: { increment: 1 },
        },
      });
      if (count === 0) throw new ConcurrencyError('Lead', lead.id);
      lead.markPersisted(lead.version + 1);
    }
    await this.events.publish(lead.pullEvents());
  }

  async purgeDeletedBefore(cutoff: Date): Promise<number> {
    const { count } = await this.txHost.tx.lead.deleteMany({
      where: { deletedAt: { lt: cutoff } },
    });
    return count;
  }
}

export function toLead(row: LeadRow): Lead {
  return Lead.restore(
    row.id,
    {
      name: row.name,
      email: row.email,
      company: row.company,
      message: row.message,
      locale: row.locale,
      source: row.source,
      utm: (row.utm ?? {}) as LeadUtm,
      ip: row.ip,
      userAgent: row.userAgent,
      status: row.status,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      deletedAt: row.deletedAt,
    },
    row.version,
  );
}
