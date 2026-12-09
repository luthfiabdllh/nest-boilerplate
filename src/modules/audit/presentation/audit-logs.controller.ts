import { Controller, Get, Query } from '@nestjs/common';
import { QueryBus } from '@nestjs/cqrs';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import * as z from 'zod';
import { ApiEnvelope } from '@core/http/api-docs.js';
import { RequirePermissions } from '@core/security/decorators.js';
import { type CursorPage, cursorPaginationSchema } from '@shared/application/pagination.js';
import { ListAuditLogsQuery } from '../application/list-audit-logs.query.js';
import type { AuditLogDto } from '../application/ports/audit-log.store.js';

const listAuditLogsQuerySchema = cursorPaginationSchema.extend({
  actorId: z.uuid().optional(),
  entityType: z.string().max(50).optional(),
  entityId: z.string().max(100).optional(),
  action: z.string().max(100).optional(),
});
type ListAuditLogsQueryDto = z.infer<typeof listAuditLogsQuerySchema>;

const auditLogSchema = z
  .object({
    id: z.uuid(),
    occurredAt: z.iso.datetime(),
    action: z.string(),
    entityType: z.string(),
    entityId: z.string().nullable(),
    actorId: z.uuid().nullable(),
    metadata: z.record(z.string(), z.unknown()),
    ip: z.string().nullable(),
    userAgent: z.string().nullable(),
    requestId: z.string().nullable(),
  })
  .meta({ id: 'AuditLog' });

@ApiTags('audit')
@Controller('audit-logs')
@RequirePermissions('audit:read')
export class AuditLogsController {
  constructor(private readonly queryBus: QueryBus) {}

  @Get()
  @ApiOperation({
    summary: 'Audit trail, newest first',
    description: 'Cursor pagination: pass `meta.nextCursor` as `cursor` to get the next page.',
  })
  @ApiEnvelope(auditLogSchema, { list: 'cursor' })
  list(
    @Query({ schema: listAuditLogsQuerySchema }) query: ListAuditLogsQueryDto,
  ): Promise<CursorPage<AuditLogDto>> {
    const { cursor, limit, ...filter } = query;
    return this.queryBus.execute(new ListAuditLogsQuery(filter, limit, cursor));
  }
}
