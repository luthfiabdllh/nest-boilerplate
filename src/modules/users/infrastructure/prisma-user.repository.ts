import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { RequestContext } from '@core/context/request-context.js';
import type { PrismaTransactionalAdapter } from '@core/database/database.module.js';
import { withoutDeleted } from '@core/database/soft-delete.js';
import { OutboxEventPublisher } from '@core/outbox/outbox-event-publisher.js';
import { Prisma } from '@generated/prisma/client.js';
import { UserEvents, type UserPurgedPayload } from '@shared/contracts/users/users.events.js';
import { ConcurrencyError } from '@shared/domain/domain-error.js';
import { createDomainEvent } from '@shared/domain/domain-event.js';
import { normalizeEmail, type User } from '../domain/user.entity.js';
import { UserEmailTakenError } from '../domain/user.errors.js';
import type { UserRepository } from '../domain/user.repository.js';
import { toUserDomain } from './user.mapper.js';

/** Owns `users.users`. Soft-deleted rows are invisible; writes are version-checked. */
@Injectable()
export class PrismaUserRepository implements UserRepository {
  constructor(
    private readonly txHost: TransactionHost<PrismaTransactionalAdapter>,
    private readonly events: OutboxEventPublisher,
    private readonly context: RequestContext,
  ) {}

  async findById(id: string): Promise<User | null> {
    const row = await this.txHost.tx.user.findFirst({ where: withoutDeleted({ id }) });
    return row ? toUserDomain(row) : null;
  }

  async findByEmail(email: string): Promise<User | null> {
    const row = await this.txHost.tx.user.findFirst({
      where: withoutDeleted({ email: normalizeEmail(email) }),
    });
    return row ? toUserDomain(row) : null;
  }

  async save(user: User): Promise<void> {
    const actorId = this.context.actorId ?? null;
    const data = {
      email: user.email,
      name: user.name,
      role: user.role,
      status: user.status,
      updatedAt: user.updatedAt,
      deletedAt: user.deletedAt,
      updatedBy: actorId,
    };

    try {
      if (user.version === 0) {
        await this.txHost.tx.user.create({
          data: { ...data, id: user.id, createdAt: user.createdAt, createdBy: actorId, version: 1 },
        });
        user.markPersisted(1);
      } else {
        const { count } = await this.txHost.tx.user.updateMany({
          where: withoutDeleted({ id: user.id, version: user.version }),
          data: { ...data, version: { increment: 1 } },
        });
        if (count === 0) throw new ConcurrencyError('User', user.id);
        user.markPersisted(user.version + 1);
      }
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new UserEmailTakenError();
      }
      throw error;
    }

    await this.events.publish(user.pullEvents());
  }

  async purgeDeletedBefore(cutoff: Date, limit: number): Promise<string[]> {
    const rows = await this.txHost.tx.user.findMany({
      where: { deletedAt: { lt: cutoff } },
      select: { id: true },
      orderBy: { deletedAt: 'asc' },
      take: limit,
    });
    const ids = rows.map((row) => row.id);
    if (ids.length === 0) return [];

    await this.txHost.tx.user.deleteMany({ where: { id: { in: ids } } });
    await this.events.publish(
      ids.map((userId) =>
        createDomainEvent<UserPurgedPayload>(UserEvents.purged, userId, { userId }),
      ),
    );
    return ids;
  }
}
