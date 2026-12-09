import { Body, Controller, Delete, Get, HttpStatus, Param, Post, Query } from '@nestjs/common';
import { CommandBus, QueryBus } from '@nestjs/cqrs';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { RequestActor } from '@core/context/request-context.js';
import { ApiEnvelope } from '@core/http/api-docs.js';
import { CurrentActor, RequirePermissions } from '@core/security/decorators.js';
import {
  type OffsetPagination,
  offsetPaginationSchema,
  type Paginated,
} from '@shared/application/pagination.js';
import {
  type CreatedInvitation,
  CreateInvitationCommand,
  RevokeInvitationCommand,
} from '../application/commands/invitations.commands.js';
import type { InvitationDto } from '../application/ports/users-read-model.js';
import { ListInvitationsQuery } from '../application/queries/users.queries.js';
import {
  type CreateInvitationBody,
  createInvitationBodySchema,
  createdInvitationSchema,
  invitationIdParamSchema,
  invitationSchema,
} from './users.schemas.js';

@ApiTags('users')
@Controller('users/invitations')
@RequirePermissions('users:invite')
export class InvitationsController {
  constructor(
    private readonly commandBus: CommandBus,
    private readonly queryBus: QueryBus,
  ) {}

  @Post()
  @ApiOperation({
    summary: 'Invite someone by email',
    description:
      'Emails a one-time link. Inviting the same email again revokes the previous invitation (resend).',
  })
  @ApiEnvelope(createdInvitationSchema, { status: HttpStatus.CREATED })
  create(
    @Body({ schema: createInvitationBodySchema }) body: CreateInvitationBody,
    @CurrentActor() actor: RequestActor,
  ): Promise<CreatedInvitation> {
    return this.commandBus.execute(
      new CreateInvitationCommand(body.email, body.role, actor.userId),
    );
  }

  @Get()
  @ApiOperation({ summary: 'List open invitations (pending and expired)' })
  @ApiEnvelope(invitationSchema, { list: 'offset' })
  list(
    @Query({ schema: offsetPaginationSchema }) page: OffsetPagination,
  ): Promise<Paginated<InvitationDto>> {
    return this.queryBus.execute(new ListInvitationsQuery(page));
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Revoke an invitation' })
  @ApiEnvelope(null)
  async revoke(@Param('id', { schema: invitationIdParamSchema }) id: string): Promise<null> {
    await this.commandBus.execute(new RevokeInvitationCommand(id));
    return null;
  }
}
