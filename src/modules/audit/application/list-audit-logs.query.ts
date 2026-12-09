import { Inject } from '@nestjs/common';
import { type IQueryHandler, Query, QueryHandler } from '@nestjs/cqrs';
import { type CursorPage, decodeCursor } from '@shared/application/pagination.js';
import { DomainError } from '@shared/domain/domain-error.js';
import { ErrorCode } from '@shared/errors/error-codes.js';
import {
  AUDIT_LOG_STORE,
  type AuditLogCursor,
  type AuditLogDto,
  type AuditLogFilter,
  type AuditLogStore,
} from './ports/audit-log.store.js';

export class ListAuditLogsQuery extends Query<CursorPage<AuditLogDto>> {
  constructor(
    public readonly filter: AuditLogFilter,
    public readonly limit: number,
    public readonly cursor?: string,
  ) {
    super();
  }
}

export class InvalidAuditCursorError extends DomainError {
  constructor() {
    super('validation', ErrorCode.AUDIT_INVALID_CURSOR, 'The cursor is invalid.');
  }
}

@QueryHandler(ListAuditLogsQuery)
export class ListAuditLogsHandler implements IQueryHandler<ListAuditLogsQuery> {
  constructor(@Inject(AUDIT_LOG_STORE) private readonly store: AuditLogStore) {}

  execute({ filter, limit, cursor }: ListAuditLogsQuery): Promise<CursorPage<AuditLogDto>> {
    return this.store.list(filter, limit, cursor ? parseCursor(cursor) : undefined);
  }
}

function parseCursor(cursor: string): AuditLogCursor {
  const value = decodeCursor(cursor);
  const occurredAt = typeof value?.t === 'string' ? new Date(value.t) : null;
  if (!occurredAt || Number.isNaN(occurredAt.getTime()) || typeof value?.id !== 'string') {
    throw new InvalidAuditCursorError();
  }
  return { occurredAt, id: value.id };
}
