import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import type { PrismaTransactionalAdapter } from '@core/database/database.module.js';
import { withoutDeleted } from '@core/database/soft-delete.js';
import type { Prisma } from '@generated/prisma/client.js';
import { Paginated, toSkipTake } from '@shared/application/pagination.js';
import type { UserDto } from '@shared/contracts/users/user.dto.js';
import type {
  InvitationDto,
  UserListCriteria,
  UsersReadModel,
} from '../application/ports/users-read-model.js';
import { normalizeEmail } from '../domain/user.entity.js';
import { toInvitationDto, toUserDtoFromRow } from './user.mapper.js';

@Injectable()
export class PrismaUsersReadModel implements UsersReadModel {
  constructor(private readonly txHost: TransactionHost<PrismaTransactionalAdapter>) {}

  async list(criteria: UserListCriteria): Promise<Paginated<UserDto>> {
    const search = criteria.search?.trim();
    const where = withoutDeleted<Prisma.UserWhereInput>({
      ...(criteria.role ? { role: criteria.role } : {}),
      ...(criteria.status ? { status: criteria.status } : {}),
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: 'insensitive' } },
              { email: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    });

    const [total, rows] = await Promise.all([
      this.txHost.tx.user.count({ where }),
      this.txHost.tx.user.findMany({
        where,
        // `id` breaks ties so pages are stable.
        orderBy: [{ [criteria.sortBy]: criteria.sortOrder }, { id: criteria.sortOrder }],
        ...toSkipTake(criteria),
      }),
    ]);
    return Paginated.of(rows.map(toUserDtoFromRow), total, criteria);
  }

  async findById(id: string): Promise<UserDto | null> {
    const row = await this.txHost.tx.user.findFirst({ where: withoutDeleted({ id }) });
    return row ? toUserDtoFromRow(row) : null;
  }

  async findByEmail(email: string): Promise<UserDto | null> {
    const row = await this.txHost.tx.user.findFirst({
      where: withoutDeleted({ email: normalizeEmail(email) }),
    });
    return row ? toUserDtoFromRow(row) : null;
  }

  async listOpenInvitations(page: {
    page: number;
    limit: number;
  }): Promise<Paginated<InvitationDto>> {
    const where = { acceptedAt: null, revokedAt: null };
    const [total, rows] = await Promise.all([
      this.txHost.tx.invitation.count({ where }),
      this.txHost.tx.invitation.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        ...toSkipTake(page),
      }),
    ]);
    const now = new Date();
    return Paginated.of(
      rows.map((row) => toInvitationDto(row, now)),
      total,
      page,
    );
  }
}
