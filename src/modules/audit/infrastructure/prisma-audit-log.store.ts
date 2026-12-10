import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import type { PrismaTransactionalAdapter } from '@core/database/database.module.js';
import type { Prisma } from '@generated/prisma/client.js';
import { CursorPage } from '@shared/application/pagination.js';
import type { AuditEntry } from '../application/audit-entry.js';
import type {
  AuditLogCursor,
  AuditLogDto,
  AuditLogFilter,
  AuditLogStore,
} from '../application/ports/audit-log.store.js';

/** Owns `audit.audit_logs`. */
@Injectable()
export class PrismaAuditLogStore implements AuditLogStore {
  constructor(private readonly txHost: TransactionHost<PrismaTransactionalAdapter>) {}

  async record(entry: AuditEntry): Promise<void> {
    await this.txHost.tx.auditLog.createMany({
      data: [{ ...entry, metadata: entry.metadata as Prisma.InputJsonObject }],
      skipDuplicates: true,
    });
  }

  async list(
    filter: AuditLogFilter,
    limit: number,
    after?: AuditLogCursor,
  ): Promise<CursorPage<AuditLogDto>> {
    const where: Prisma.AuditLogWhereInput = {
      ...filter,
      ...(after
        ? {
            OR: [
              { occurredAt: { lt: after.occurredAt } },
              { occurredAt: after.occurredAt, id: { lt: after.id } },
            ],
          }
        : {}),
    };
    const rows = await this.txHost.tx.auditLog.findMany({
      where,
      orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
    });

    return CursorPage.fromOverfetch(
      rows.map((row): AuditLogDto => ({
        ...row,
        occurredAt: row.occurredAt.toISOString(),
        metadata: (row.metadata ?? {}) as Record<string, unknown>,
      })),
      limit,
      (row) => ({ t: row.occurredAt, id: row.id }),
    );
  }

  async deleteOlderThan(cutoff: Date): Promise<number> {
    const { count } = await this.txHost.tx.auditLog.deleteMany({
      where: { occurredAt: { lt: cutoff } },
    });
    return count;
  }
}
