import { Injectable } from '@nestjs/common';
import { CommandBus } from '@nestjs/cqrs';
import { Cron } from '@nestjs/schedule';
import { AppConfig } from '@core/config/app-config.js';
import { PurgeDeletedLeadsCommand } from '../application/commands/lead.commands.js';

const DAY_MS = 86_400_000;

/** Daily purge of soft-deleted leads, when PURGE_DELETED_AFTER_DAYS is set (ADR 0010). */
@Injectable()
export class LeadsRetention {
  constructor(
    private readonly config: AppConfig,
    private readonly commandBus: CommandBus,
  ) {}

  @Cron('35 3 * * *')
  async purge(now: Date = new Date()): Promise<number | null> {
    const days = this.config.get('PURGE_DELETED_AFTER_DAYS', { infer: true });
    if (!days) return null;
    return this.commandBus.execute(
      new PurgeDeletedLeadsCommand(new Date(now.getTime() - days * DAY_MS)),
    );
  }
}
