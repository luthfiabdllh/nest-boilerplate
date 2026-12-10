import type { LeadStatus } from '@shared/contracts/leads/leads.events.js';
import type { Lead, LeadUtm } from '../domain/lead.entity.js';

/** A lead as API clients (the admin UI) see it. */
export interface LeadDto {
  id: string;
  name: string;
  email: string;
  company: string | null;
  message: string;
  locale: string;
  source: string | null;
  utm: LeadUtm;
  ip: string | null;
  userAgent: string | null;
  status: LeadStatus;
  /** Optimistic-locking version: send it back with updates. */
  version: number;
  createdAt: string;
  updatedAt: string;
}

export function toLeadDto(lead: Lead): LeadDto {
  const { deletedAt: _deletedAt, createdAt, updatedAt, ...props } = lead.snapshot;
  return {
    id: lead.id,
    ...props,
    version: lead.version,
    createdAt: createdAt.toISOString(),
    updatedAt: updatedAt.toISOString(),
  };
}
