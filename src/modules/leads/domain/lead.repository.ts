import type { Lead } from './lead.entity.js';

/**
 * Write-side persistence port. Implementations never return soft-deleted
 * rows, persist with optimistic locking (`version`) and publish the
 * aggregate's pending events in the same transaction.
 */
export interface LeadRepository {
  findById(id: string): Promise<Lead | null>;
  /** Insert (version 0) or update; throws ConcurrencyError when the version is stale. */
  save(entity: Lead): Promise<void>;
  /** Hard-deletes leads soft-deleted before `cutoff` (retention, ADR 0010). Returns the count. */
  purgeDeletedBefore(cutoff: Date): Promise<number>;
}

export const LEAD_REPOSITORY = Symbol('LeadRepository');
