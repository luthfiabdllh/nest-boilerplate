import { Injectable, Logger } from '@nestjs/common';
import { CommandBus } from '@nestjs/cqrs';
import { Cron } from '@nestjs/schedule';
import { AppConfig } from '@core/config/app-config.js';
import { PruneAuditLogsCommand } from '../application/prune-audit-logs.command.js';

const DAY_MS = 86_400_000;

/** Daily pruning of old audit entries, when AUDIT_RETENTION_DAYS is set (ADR 0010). */
@Injectable()
export class AuditRetention {
  private readonly logger = new Logger(AuditRetention.name);

  constructor(
    private readonly config: AppConfig,
    private readonly commandBus: CommandBus,
  ) {}

  @Cron('45 3 * * *')
  async prune(now: Date = new Date()): Promise<number | null> {
    const days = this.config.get('AUDIT_RETENTION_DAYS', { infer: true });
    if (!days) return null;
    const deleted = await this.commandBus.execute(
      new PruneAuditLogsCommand(new Date(now.getTime() - days * DAY_MS)),
    );
    if (deleted > 0) this.logger.log(`Pruned ${deleted} audit log entries older than ${days} days`);
    return deleted;
  }
}
