import { Inject } from '@nestjs/common';
import { Command, CommandHandler, type ICommandHandler } from '@nestjs/cqrs';
import { Transactional } from '@nestjs-cls/transactional';
import type { UserDto, UserStatus } from '@shared/contracts/users/user.dto.js';
import { ConcurrencyError } from '@shared/domain/domain-error.js';
import type { Role } from '@shared/rbac/rbac.js';
import { CannotModifySelfError, UserNotFoundError } from '../../domain/user.errors.js';
import { USER_REPOSITORY, type UserRepository } from '../../domain/user.repository.js';
import { toUserDto } from '../user-dto.mapper.js';

/** Admin edit of another user (`PATCH /users/:id`). */
export class UpdateUserCommand extends Command<UserDto> {
  constructor(
    public readonly userId: string,
    public readonly actorId: string,
    public readonly changes: { name?: string; role?: Role; status?: UserStatus; version: number },
  ) {
    super();
  }
}

@CommandHandler(UpdateUserCommand)
export class UpdateUserHandler implements ICommandHandler<UpdateUserCommand> {
  constructor(@Inject(USER_REPOSITORY) private readonly users: UserRepository) {}

  @Transactional()
  async execute({ userId, actorId, changes }: UpdateUserCommand): Promise<UserDto> {
    const user = await this.users.findById(userId);
    if (!user) throw new UserNotFoundError(userId);
    // Fail fast; the repository re-checks atomically on write.
    if (user.version !== changes.version) throw new ConcurrencyError('User', userId);

    if (userId === actorId) {
      if (changes.role !== undefined && changes.role !== user.role) {
        throw new CannotModifySelfError('change the role of');
      }
      if (changes.status === 'inactive') throw new CannotModifySelfError('deactivate');
    }

    if (changes.name !== undefined) user.rename(changes.name);
    if (changes.role !== undefined) user.changeRole(changes.role);
    if (changes.status !== undefined) user.changeStatus(changes.status);

    if (user.domainEvents.length > 0) await this.users.save(user);
    return toUserDto(user);
  }
}
