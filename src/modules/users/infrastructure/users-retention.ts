import { Inject, Injectable } from '@nestjs/common';
import { CommandBus } from '@nestjs/cqrs';
import { Cron } from '@nestjs/schedule';
import { PurgeDeletedUsersCommand } from '../application/commands/purge-deleted-users.command.js';
import { USERS_SETTINGS, type UsersSettings } from '../application/ports/users-settings.js';

const DAY_MS = 86_400_000;

/**
 * Daily purge of soft-deleted users and closed invitations, when
 * PURGE_DELETED_AFTER_DAYS is set (ADR 0010). Runs on every instance; the
 * purge and the consumers of `users.user-purged` are idempotent.
 */
@Injectable()
export class UsersRetention {
  constructor(
    @Inject(USERS_SETTINGS) private readonly settings: UsersSettings,
    private readonly commandBus: CommandBus,
  ) {}

  @Cron('30 3 * * *')
  async purge(now: Date = new Date()) {
    const days = this.settings.purgeDeletedAfterDays;
    if (!days) return null;
    return this.commandBus.execute(
      new PurgeDeletedUsersCommand(new Date(now.getTime() - days * DAY_MS)),
    );
  }
}
