import type { CursorPage } from '@shared/application/pagination.js';
import type { AuditEntry } from '../audit-entry.js';

export interface AuditLogDto {
  id: string;
  occurredAt: string;
  action: string;
  entityType: string;
  entityId: string | null;
  actorId: string | null;
  metadata: Record<string, unknown>;
  ip: string | null;
  userAgent: string | null;
  requestId: string | null;
}

export interface AuditLogFilter {
  actorId?: string;
  entityType?: string;
  entityId?: string;
  action?: string;
}

/** Position in the newest-first ordering (occurredAt desc, id desc). */
export interface AuditLogCursor {
  occurredAt: Date;
  id: string;
}

export interface AuditLogStore {
  /** Append-only. Recording an entry whose id exists is a no-op. */
  record(entry: AuditEntry): Promise<void>;
  /** Deletes entries that occurred before `cutoff` (retention). Returns the count. */
  deleteOlderThan(cutoff: Date): Promise<number>;
  list(
    filter: AuditLogFilter,
    limit: number,
    after?: AuditLogCursor,
  ): Promise<CursorPage<AuditLogDto>>;
}

export const AUDIT_LOG_STORE = Symbol('AuditLogStore');
