import {
  Body,
  Controller,
  Delete,
  Get,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { CommandBus, QueryBus } from '@nestjs/cqrs';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { RequestActor } from '@core/context/request-context.js';
import { ApiEnvelope } from '@core/http/api-docs.js';
import { CurrentActor, RequirePermissions } from '@core/security/decorators.js';
import type { Paginated } from '@shared/application/pagination.js';
import type { UserDto } from '@shared/contracts/users/user.dto.js';
import { CreateUserCommand } from '@shared/contracts/users/users.contracts.js';
import { VersionRequiredError } from '@shared/domain/domain-error.js';
import { DeleteUserCommand } from '../application/commands/delete-user.command.js';
import { UpdateUserCommand } from '../application/commands/update-user.command.js';
import { GetUserQuery, ListUsersQuery } from '../application/queries/users.queries.js';
import {
  type CreateUserBody,
  createUserBodySchema,
  type ListUsersQueryDto,
  listUsersQuerySchema,
  type UpdateUserBody,
  updateUserBodySchema,
  userIdParamSchema,
  userSchema,
} from './users.schemas.js';

@ApiTags('users')
@Controller('users')
export class UsersController {
  constructor(
    private readonly commandBus: CommandBus,
    private readonly queryBus: QueryBus,
  ) {}

  @Get()
  @RequirePermissions('users:read')
  @ApiOperation({ summary: 'List users (search, filter, sort, paginate)' })
  @ApiEnvelope(userSchema, { list: 'offset' })
  list(
    @Query({ schema: listUsersQuerySchema }) query: ListUsersQueryDto,
  ): Promise<Paginated<UserDto>> {
    return this.queryBus.execute(
      new ListUsersQuery({
        page: query.page,
        limit: query.limit,
        search: query.search || undefined,
        role: query.role === 'all' ? undefined : query.role,
        status: query.status === 'all' ? undefined : query.status,
        sortBy: query.sortBy,
        sortOrder: query.sortOrder,
      }),
    );
  }

  @Get(':id')
  @RequirePermissions('users:read')
  @ApiOperation({ summary: 'Get a user' })
  @ApiEnvelope(userSchema)
  get(@Param('id', { schema: userIdParamSchema }) id: string): Promise<UserDto> {
    return this.queryBus.execute(new GetUserQuery(id));
  }

  @Post()
  @RequirePermissions('users:create')
  @ApiOperation({
    summary: 'Create a user',
    description: 'The user has no password yet: the auth module emails a link to set one.',
  })
  @ApiEnvelope(userSchema, { status: HttpStatus.CREATED })
  create(
    @Body({ schema: createUserBodySchema }) body: CreateUserBody,
    @CurrentActor() actor: RequestActor,
  ): Promise<UserDto> {
    return this.commandBus.execute(
      new CreateUserCommand({ ...body, origin: 'admin', actorId: actor.userId }),
    );
  }

  @Patch(':id')
  @RequirePermissions('users:update')
  @ApiOperation({
    summary: 'Update a user',
    description:
      'Requires the `version` from the last read: 428 VERSION_REQUIRED without it, 409 CONCURRENCY_CONFLICT when stale.',
  })
  @ApiEnvelope(userSchema)
  update(
    @Param('id', { schema: userIdParamSchema }) id: string,
    @Body({ schema: updateUserBodySchema }) body: UpdateUserBody,
    @CurrentActor() actor: RequestActor,
  ): Promise<UserDto> {
    const { version, ...changes } = body;
    if (version === undefined) throw new VersionRequiredError();
    return this.commandBus.execute(
      new UpdateUserCommand(id, actor.userId, { ...changes, version }),
    );
  }

  @Delete(':id')
  @RequirePermissions('users:delete')
  @ApiOperation({ summary: 'Delete a user (soft delete; frees the email)' })
  @ApiEnvelope(null)
  async delete(
    @Param('id', { schema: userIdParamSchema }) id: string,
    @CurrentActor() actor: RequestActor,
  ): Promise<null> {
    await this.commandBus.execute(new DeleteUserCommand(id, actor.userId));
    return null;
  }
}
