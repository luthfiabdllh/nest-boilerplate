import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import type { PrismaTransactionalAdapter } from '@core/database/database.module.js';
import { withoutDeleted } from '@core/database/soft-delete.js';
import type { Prisma } from '@generated/prisma/client.js';
import { Paginated, toSkipTake } from '@shared/application/pagination.js';
import { type LeadDto, toLeadDto } from '../application/lead-dto.js';
import type { LeadListCriteria, LeadsReadModel } from '../application/ports/leads-read-model.js';
import { toLead } from './prisma-lead.repository.js';

@Injectable()
export class PrismaLeadsReadModel implements LeadsReadModel {
  constructor(private readonly txHost: TransactionHost<PrismaTransactionalAdapter>) {}

  async list(criteria: LeadListCriteria): Promise<Paginated<LeadDto>> {
    const search = criteria.search?.trim();
    const where = withoutDeleted<Prisma.LeadWhereInput>({
      ...(criteria.status ? { status: criteria.status } : {}),
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: 'insensitive' } },
              { email: { contains: search, mode: 'insensitive' } },
              { company: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    });
    const [total, rows] = await Promise.all([
      this.txHost.tx.lead.count({ where }),
      this.txHost.tx.lead.findMany({
        where,
        orderBy: [{ [criteria.sortBy]: criteria.sortOrder }, { id: criteria.sortOrder }],
        ...toSkipTake(criteria),
      }),
    ]);
    return Paginated.of(
      rows.map((row) => toLeadDto(toLead(row))),
      total,
      criteria,
    );
  }

  async findById(id: string): Promise<LeadDto | null> {
    const row = await this.txHost.tx.lead.findFirst({ where: withoutDeleted({ id }) });
    return row ? toLeadDto(toLead(row)) : null;
  }
}
