import { ConcurrencyError } from '@shared/domain/domain-error.js';
import type { DomainEvent } from '@shared/domain/domain-event.js';
import { Lead } from '../domain/lead.entity.js';
import type { LeadRepository } from '../domain/lead.repository.js';

/**
 * In-memory adapter for unit tests: same contract as the Prisma one
 * (version checks, soft delete), no database. Events "published" on save
 * are collected in `published`.
 */
export class InMemoryLeadRepository implements LeadRepository {
  readonly published: DomainEvent[] = [];
  private readonly rows = new Map<string, Lead>();

  async findById(id: string): Promise<Lead | null> {
    const lead = this.rows.get(id);
    return lead && !lead.isDeleted ? clone(lead) : null;
  }

  async save(lead: Lead): Promise<void> {
    const stored = this.rows.get(lead.id);
    if (lead.version !== 0 && (!stored || stored.isDeleted || stored.version !== lead.version)) {
      throw new ConcurrencyError('Lead', lead.id);
    }
    lead.markPersisted(lead.version + 1);
    this.published.push(...lead.pullEvents());
    this.rows.set(lead.id, clone(lead));
  }

  async purgeDeletedBefore(cutoff: Date): Promise<number> {
    let count = 0;
    for (const [id, lead] of this.rows) {
      if (lead.deletedAt && lead.deletedAt < cutoff) {
        this.rows.delete(id);
        count++;
      }
    }
    return count;
  }

  /** Every stored row, deleted ones included. */
  get size(): number {
    return this.rows.size;
  }
}

const clone = (lead: Lead) => Lead.restore(lead.id, lead.snapshot, lead.version);
