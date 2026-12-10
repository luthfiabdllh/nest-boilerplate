import { Module } from '@nestjs/common';
import { ListAuditLogsHandler } from './application/list-audit-logs.query.js';
import { AUDIT_LOG_STORE } from './application/ports/audit-log.store.js';
import { PruneAuditLogsHandler } from './application/prune-audit-logs.command.js';
import { AuditRetention } from './infrastructure/audit-retention.js';
import { AuditLogConsumer } from './infrastructure/audit-log.consumer.js';
import { PrismaAuditLogStore } from './infrastructure/prisma-audit-log.store.js';
import { AuditLogsController } from './presentation/audit-logs.controller.js';

/**
 * Audit trail: records the domain events listed in `AUDITED_TOPICS` (from
 * every module) via the outbox, and serves them at `GET /v1/audit-logs`.
 * Owns the `audit` PostgreSQL schema.
 */
@Module({
  controllers: [AuditLogsController],
  providers: [
    ListAuditLogsHandler,
    PruneAuditLogsHandler,
    AuditRetention,
    AuditLogConsumer,
    { provide: AUDIT_LOG_STORE, useClass: PrismaAuditLogStore },
  ],
})
export class AuditModule {}
