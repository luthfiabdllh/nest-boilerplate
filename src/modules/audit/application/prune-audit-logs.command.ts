import { Inject } from '@nestjs/common';
import { Command, CommandHandler, type ICommandHandler } from '@nestjs/cqrs';
import { AUDIT_LOG_STORE, type AuditLogStore } from './ports/audit-log.store.js';

/** Deletes audit entries that occurred before `cutoff` (AUDIT_RETENTION_DAYS, ADR 0010). */
export class PruneAuditLogsCommand extends Command<number> {
  constructor(public readonly cutoff: Date) {
    super();
  }
}

@CommandHandler(PruneAuditLogsCommand)
export class PruneAuditLogsHandler implements ICommandHandler<PruneAuditLogsCommand> {
  constructor(@Inject(AUDIT_LOG_STORE) private readonly store: AuditLogStore) {}

  execute({ cutoff }: PruneAuditLogsCommand): Promise<number> {
    return this.store.deleteOlderThan(cutoff);
  }
}
