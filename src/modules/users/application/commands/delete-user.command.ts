import { Inject } from '@nestjs/common';
import { Command, CommandBus, CommandHandler, type ICommandHandler } from '@nestjs/cqrs';
import { Transactional } from '@nestjs-cls/transactional';
import { RevokeUserSessionsCommand } from '@shared/contracts/auth/auth.contracts.js';
import { DeleteUserAccountCommand } from '@shared/contracts/users/users.contracts.js';
import { CannotModifySelfError, UserNotFoundError } from '../../domain/user.errors.js';
import { USER_REPOSITORY, type UserRepository } from '../../domain/user.repository.js';

/** Soft-deletes a user (`DELETE /users/:id`) and ends their sessions. */
export class DeleteUserCommand extends Command<void> {
  constructor(
    public readonly userId: string,
    public readonly actorId: string,
  ) {
    super();
  }
}

@CommandHandler(DeleteUserCommand)
export class DeleteUserHandler implements ICommandHandler<DeleteUserCommand> {
  constructor(
    @Inject(USER_REPOSITORY) private readonly users: UserRepository,
    private readonly commandBus: CommandBus,
  ) {}

  async execute({ userId, actorId }: DeleteUserCommand): Promise<void> {
    if (userId === actorId) throw new CannotModifySelfError('delete');
    await this.softDelete(userId);
    // After commit, synchronously: the user's tokens stop working right away.
    await this.commandBus.execute(new RevokeUserSessionsCommand(userId, 'user_deleted'));
  }

  @Transactional()
  private async softDelete(userId: string): Promise<void> {
    const user = await this.users.findById(userId);
    if (!user) throw new UserNotFoundError(userId);
    user.delete();
    await this.users.save(user);
  }
}

/** Contract command (e.g. `auth` undoing a failed sign-up). */
@CommandHandler(DeleteUserAccountCommand)
export class DeleteUserAccountHandler implements ICommandHandler<DeleteUserAccountCommand> {
  constructor(@Inject(USER_REPOSITORY) private readonly users: UserRepository) {}

  @Transactional()
  async execute({ userId }: DeleteUserAccountCommand): Promise<void> {
    const user = await this.users.findById(userId);
    if (!user) return;
    user.delete();
    await this.users.save(user);
  }
}
