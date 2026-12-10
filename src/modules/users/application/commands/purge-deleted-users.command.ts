import { Inject, Logger } from '@nestjs/common';
import { Command, CommandHandler, type ICommandHandler } from '@nestjs/cqrs';
import { Transactional } from '@nestjs-cls/transactional';
import {
  INVITATION_REPOSITORY,
  type InvitationRepository,
  USER_REPOSITORY,
  type UserRepository,
} from '../../domain/user.repository.js';

const BATCH_SIZE = 200;

/**
 * Hard-deletes users soft-deleted before `cutoff` (one transaction per batch,
 * each publishing `users.user-purged` so other modules erase their data) and
 * invitations closed before `cutoff`. Retention policy: ADR 0010.
 */
export class PurgeDeletedUsersCommand extends Command<{ users: number; invitations: number }> {
  constructor(public readonly cutoff: Date) {
    super();
  }
}

@CommandHandler(PurgeDeletedUsersCommand)
export class PurgeDeletedUsersHandler implements ICommandHandler<PurgeDeletedUsersCommand> {
  private readonly logger = new Logger(PurgeDeletedUsersHandler.name);

  constructor(
    @Inject(USER_REPOSITORY) private readonly users: UserRepository,
    @Inject(INVITATION_REPOSITORY) private readonly invitations: InvitationRepository,
  ) {}

  async execute({ cutoff }: PurgeDeletedUsersCommand) {
    let users = 0;
    for (;;) {
      const purged = await this.purgeBatch(cutoff);
      users += purged.length;
      if (purged.length < BATCH_SIZE) break;
    }
    const invitations = await this.purgeInvitations(cutoff);
    if (users + invitations > 0) {
      this.logger.log(`Purged ${users} deleted users and ${invitations} closed invitations`);
    }
    return { users, invitations };
  }

  /** One transaction per batch: the deletes and their events commit together. */
  @Transactional()
  private purgeBatch(cutoff: Date): Promise<string[]> {
    return this.users.purgeDeletedBefore(cutoff, BATCH_SIZE);
  }

  @Transactional()
  private purgeInvitations(cutoff: Date): Promise<number> {
    return this.invitations.purgeClosedBefore(cutoff);
  }
}
