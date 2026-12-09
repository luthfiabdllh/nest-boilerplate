import { Inject } from '@nestjs/common';
import { Command, CommandHandler, type ICommandHandler } from '@nestjs/cqrs';
import { Transactional } from '@nestjs-cls/transactional';
import { CannotModifySelfError, UserNotFoundError } from '../../domain/user.errors.js';
import { USER_REPOSITORY, type UserRepository } from '../../domain/user.repository.js';

/** Soft-deletes a user (`DELETE /users/:id`). */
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
  constructor(@Inject(USER_REPOSITORY) private readonly users: UserRepository) {}

  @Transactional()
  async execute({ userId, actorId }: DeleteUserCommand): Promise<void> {
    if (userId === actorId) throw new CannotModifySelfError('delete');
    const user = await this.users.findById(userId);
    if (!user) throw new UserNotFoundError(userId);
    user.delete();
    await this.users.save(user);
  }
}
