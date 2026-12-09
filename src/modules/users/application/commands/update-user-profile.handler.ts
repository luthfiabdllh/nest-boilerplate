import { Inject } from '@nestjs/common';
import { CommandHandler, type ICommandHandler } from '@nestjs/cqrs';
import { Transactional } from '@nestjs-cls/transactional';
import type { UserDto } from '@shared/contracts/users/user.dto.js';
import { UpdateUserProfileCommand } from '@shared/contracts/users/users.contracts.js';
import { ConcurrencyError } from '@shared/domain/domain-error.js';
import { UserNotFoundError } from '../../domain/user.errors.js';
import { USER_REPOSITORY, type UserRepository } from '../../domain/user.repository.js';
import { toUserDto } from '../user-dto.mapper.js';

/** Contract command: a user editing their own profile (via `auth`'s `PATCH /auth/me`). */
@CommandHandler(UpdateUserProfileCommand)
export class UpdateUserProfileHandler implements ICommandHandler<UpdateUserProfileCommand> {
  constructor(@Inject(USER_REPOSITORY) private readonly users: UserRepository) {}

  @Transactional()
  async execute({ userId, input }: UpdateUserProfileCommand): Promise<UserDto> {
    const user = await this.users.findById(userId);
    if (!user) throw new UserNotFoundError(userId);
    if (user.version !== input.version) throw new ConcurrencyError('User', userId);

    user.rename(input.name);
    if (user.domainEvents.length > 0) await this.users.save(user);
    return toUserDto(user);
  }
}
