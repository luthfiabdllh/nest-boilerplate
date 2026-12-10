import type { Paginated } from '@shared/application/pagination.js';
import type { LeadStatus } from '@shared/contracts/leads/leads.events.js';
import type { LeadDto } from '../lead-dto.js';

export interface LeadListCriteria {
  page: number;
  limit: number;
  /** Matches name, email or company. */
  search?: string;
  status?: LeadStatus;
  sortBy: 'createdAt' | 'name' | 'email';
  sortOrder: 'asc' | 'desc';
}

/** Read side (CQRS): DTOs straight from the database. Never returns soft-deleted rows. */
export interface LeadsReadModel {
  list(criteria: LeadListCriteria): Promise<Paginated<LeadDto>>;
  findById(id: string): Promise<LeadDto | null>;
}

export const LEADS_READ_MODEL = Symbol('LeadsReadModel');
