import { Inject } from '@nestjs/common';
import { IQueryHandler, Query, QueryHandler } from '@nestjs/cqrs';
import type { Paginated } from '@shared/application/pagination.js';
import type { UserDto } from '@shared/contracts/users/user.dto.js';
import { FindUserByEmailQuery, GetUserByIdQuery } from '@shared/contracts/users/users.contracts.js';
import { UserNotFoundError } from '../../domain/user.errors.js';
import {
  type InvitationDto,
  type UserListCriteria,
  USERS_READ_MODEL,
  type UsersReadModel,
} from '../ports/users-read-model.js';

// ─── Module-internal queries (admin API) ────────────────────────────────────

export class ListUsersQuery extends Query<Paginated<UserDto>> {
  constructor(public readonly criteria: UserListCriteria) {
    super();
  }
}

@QueryHandler(ListUsersQuery)
export class ListUsersHandler implements IQueryHandler<ListUsersQuery> {
  constructor(@Inject(USERS_READ_MODEL) private readonly readModel: UsersReadModel) {}

  execute({ criteria }: ListUsersQuery): Promise<Paginated<UserDto>> {
    return this.readModel.list(criteria);
  }
}

/** Like the contract `GetUserByIdQuery`, but 404s instead of returning null. */
export class GetUserQuery extends Query<UserDto> {
  constructor(public readonly userId: string) {
    super();
  }
}

@QueryHandler(GetUserQuery)
export class GetUserHandler implements IQueryHandler<GetUserQuery> {
  constructor(@Inject(USERS_READ_MODEL) private readonly readModel: UsersReadModel) {}

  async execute({ userId }: GetUserQuery): Promise<UserDto> {
    const user = await this.readModel.findById(userId);
    if (!user) throw new UserNotFoundError(userId);
    return user;
  }
}

export class ListInvitationsQuery extends Query<Paginated<InvitationDto>> {
  constructor(public readonly page: { page: number; limit: number }) {
    super();
  }
}

@QueryHandler(ListInvitationsQuery)
export class ListInvitationsHandler implements IQueryHandler<ListInvitationsQuery> {
  constructor(@Inject(USERS_READ_MODEL) private readonly readModel: UsersReadModel) {}

  execute({ page }: ListInvitationsQuery): Promise<Paginated<InvitationDto>> {
    return this.readModel.listOpenInvitations(page);
  }
}

// ─── Contract queries (other modules) ───────────────────────────────────────

@QueryHandler(GetUserByIdQuery)
export class GetUserByIdHandler implements IQueryHandler<GetUserByIdQuery> {
  constructor(@Inject(USERS_READ_MODEL) private readonly readModel: UsersReadModel) {}

  execute({ userId }: GetUserByIdQuery): Promise<UserDto | null> {
    return this.readModel.findById(userId);
  }
}

@QueryHandler(FindUserByEmailQuery)
export class FindUserByEmailHandler implements IQueryHandler<FindUserByEmailQuery> {
  constructor(@Inject(USERS_READ_MODEL) private readonly readModel: UsersReadModel) {}

  execute({ email }: FindUserByEmailQuery): Promise<UserDto | null> {
    return this.readModel.findByEmail(email);
  }
}
