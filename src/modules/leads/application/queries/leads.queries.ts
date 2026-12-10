import { Inject } from '@nestjs/common';
import { type IQueryHandler, Query, QueryHandler } from '@nestjs/cqrs';
import type { Paginated } from '@shared/application/pagination.js';
import { LeadNotFoundError } from '../../domain/lead.errors.js';
import type { LeadDto } from '../lead-dto.js';
import {
  LEADS_READ_MODEL,
  type LeadListCriteria,
  type LeadsReadModel,
} from '../ports/leads-read-model.js';

export class ListLeadsQuery extends Query<Paginated<LeadDto>> {
  constructor(public readonly criteria: LeadListCriteria) {
    super();
  }
}

@QueryHandler(ListLeadsQuery)
export class ListLeadsHandler implements IQueryHandler<ListLeadsQuery> {
  constructor(@Inject(LEADS_READ_MODEL) private readonly readModel: LeadsReadModel) {}

  execute({ criteria }: ListLeadsQuery): Promise<Paginated<LeadDto>> {
    return this.readModel.list(criteria);
  }
}

export class GetLeadQuery extends Query<LeadDto> {
  constructor(public readonly id: string) {
    super();
  }
}

@QueryHandler(GetLeadQuery)
export class GetLeadHandler implements IQueryHandler<GetLeadQuery> {
  constructor(@Inject(LEADS_READ_MODEL) private readonly readModel: LeadsReadModel) {}

  async execute({ id }: GetLeadQuery): Promise<LeadDto> {
    const dto = await this.readModel.findById(id);
    if (!dto) throw new LeadNotFoundError(id);
    return dto;
  }
}
