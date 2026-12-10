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
  UseGuards,
} from '@nestjs/common';
import { CommandBus, QueryBus } from '@nestjs/cqrs';
import { ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequestContext } from '@core/context/request-context.js';
import { ApiEnvelope } from '@core/http/api-docs.js';
import { Public, RequirePermissions } from '@core/security/decorators.js';
import { ThrottlePolicy } from '@core/security/throttle-policy.js';
import type { Paginated } from '@shared/application/pagination.js';
import { VersionRequiredError } from '@shared/domain/domain-error.js';
import {
  ChangeLeadStatusCommand,
  CreateLeadCommand,
  DeleteLeadCommand,
} from '../application/commands/lead.commands.js';
import type { LeadDto } from '../application/lead-dto.js';
import { GetLeadQuery, ListLeadsQuery } from '../application/queries/leads.queries.js';
import { LeadsApiKeyGuard } from './leads-api-key.guard.js';
import {
  type CreateLeadBody,
  createdLeadSchema,
  createLeadBodySchema,
  leadIdParamSchema,
  leadSchema,
  type ListLeadsQueryDto,
  listLeadsQuerySchema,
  type UpdateLeadBody,
  updateLeadBodySchema,
} from './leads.schemas.js';

@ApiTags('leads')
@Controller('leads')
export class LeadsController {
  constructor(
    private readonly commandBus: CommandBus,
    private readonly queryBus: QueryBus,
    private readonly context: RequestContext,
  ) {}

  /** Called by the website server (astro-boilerplate), never by browsers. */
  @Post()
  @Public()
  @UseGuards(LeadsApiKeyGuard)
  @ThrottlePolicy('email')
  @ApiHeader({ name: 'X-Api-Key', required: true, description: 'One of LEADS_API_KEYS.' })
  @ApiOperation({
    summary: 'Record a lead from the website',
    description:
      'Machine-to-machine (`X-Api-Key`). The visitor IP comes from `X-Forwarded-For` when the website is in TRUST_PROXY. Errors: 401 API_KEY_INVALID · 422 VALIDATION_FAILED · 429 RATE_LIMITED.',
  })
  @ApiEnvelope(createdLeadSchema, { status: HttpStatus.CREATED })
  create(@Body({ schema: createLeadBodySchema }) body: CreateLeadBody): Promise<{ id: string }> {
    return this.commandBus.execute(
      new CreateLeadCommand({
        ...body,
        ip: this.context.ip,
        userAgent: this.context.userAgent,
      }),
    );
  }

  @Get()
  @RequirePermissions('leads:read')
  @ApiOperation({ summary: 'List leads (newest first by default)' })
  @ApiEnvelope(leadSchema, { list: 'offset' })
  list(
    @Query({ schema: listLeadsQuerySchema }) query: ListLeadsQueryDto,
  ): Promise<Paginated<LeadDto>> {
    return this.queryBus.execute(
      new ListLeadsQuery({ ...query, search: query.search || undefined }),
    );
  }

  @Get(':id')
  @RequirePermissions('leads:read')
  @ApiOperation({ summary: 'Get a lead' })
  @ApiEnvelope(leadSchema)
  get(@Param('id', { schema: leadIdParamSchema }) id: string): Promise<LeadDto> {
    return this.queryBus.execute(new GetLeadQuery(id));
  }

  @Patch(':id')
  @RequirePermissions('leads:update')
  @ApiOperation({ summary: 'Change the status of a lead (requires `version`)' })
  @ApiEnvelope(leadSchema)
  update(
    @Param('id', { schema: leadIdParamSchema }) id: string,
    @Body({ schema: updateLeadBodySchema }) body: UpdateLeadBody,
  ): Promise<LeadDto> {
    if (body.version === undefined) throw new VersionRequiredError();
    return this.commandBus.execute(new ChangeLeadStatusCommand(id, body.status, body.version));
  }

  @Delete(':id')
  @RequirePermissions('leads:delete')
  @ApiOperation({ summary: 'Delete a lead (soft delete; purged after PURGE_DELETED_AFTER_DAYS)' })
  @ApiEnvelope(null)
  async delete(@Param('id', { schema: leadIdParamSchema }) id: string): Promise<null> {
    await this.commandBus.execute(new DeleteLeadCommand(id));
    return null;
  }
}
