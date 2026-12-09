import { Inject } from '@nestjs/common';
import { CommandHandler, type ICommandHandler } from '@nestjs/cqrs';
import { Transactional } from '@nestjs-cls/transactional';
import type { UserDto } from '@shared/contracts/users/user.dto.js';
import { CreateUserCommand } from '@shared/contracts/users/users.contracts.js';
import { User } from '../../domain/user.entity.js';
import { UserEmailTakenError } from '../../domain/user.errors.js';
import { USER_REPOSITORY, type UserRepository } from '../../domain/user.repository.js';
import { toUserDto } from '../user-dto.mapper.js';

/** Contract command: used by the admin API (`POST /users`) and by `auth` (sign-up). */
@CommandHandler(CreateUserCommand)
export class CreateUserHandler implements ICommandHandler<CreateUserCommand> {
  constructor(@Inject(USER_REPOSITORY) private readonly users: UserRepository) {}

  @Transactional()
  async execute({ input }: CreateUserCommand): Promise<UserDto> {
    if (await this.users.findByEmail(input.email)) throw new UserEmailTakenError();

    const user = User.create(
      {
        email: input.email,
        name: input.name,
        role: input.role ?? 'user',
        status: input.status ?? 'active',
      },
      input.origin,
    );
    await this.users.save(user);
    return toUserDto(user);
  }
}
