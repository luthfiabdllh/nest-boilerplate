import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import type { PrismaTransactionalAdapter } from '@core/database/database.module.js';
import { OutboxEventPublisher } from '@core/outbox/outbox-event-publisher.js';
import { ConcurrencyError } from '@shared/domain/domain-error.js';
import type { Invitation } from '../domain/invitation.entity.js';
import { normalizeEmail } from '../domain/user.entity.js';
import type { InvitationRepository } from '../domain/user.repository.js';
import { toInvitationDomain } from './user.mapper.js';

/** Owns `users.invitations`. */
@Injectable()
export class PrismaInvitationRepository implements InvitationRepository {
  constructor(
    private readonly txHost: TransactionHost<PrismaTransactionalAdapter>,
    private readonly events: OutboxEventPublisher,
  ) {}

  async findById(id: string): Promise<Invitation | null> {
    const row = await this.txHost.tx.invitation.findUnique({ where: { id } });
    return row ? toInvitationDomain(row) : null;
  }

  async findByTokenHash(tokenHash: string): Promise<Invitation | null> {
    const row = await this.txHost.tx.invitation.findUnique({ where: { tokenHash } });
    return row ? toInvitationDomain(row) : null;
  }

  async findOpenByEmail(email: string): Promise<Invitation | null> {
    const row = await this.txHost.tx.invitation.findFirst({
      where: { email: normalizeEmail(email), acceptedAt: null, revokedAt: null },
    });
    return row ? toInvitationDomain(row) : null;
  }

  async save(invitation: Invitation): Promise<void> {
    if (invitation.version === 0) {
      await this.txHost.tx.invitation.create({
        data: {
          id: invitation.id,
          email: invitation.email,
          role: invitation.role,
          tokenHash: invitation.tokenHash,
          invitedBy: invitation.invitedBy,
          expiresAt: invitation.expiresAt,
          createdAt: invitation.createdAt,
          version: 1,
        },
      });
      invitation.markPersisted(1);
    } else {
      const { count } = await this.txHost.tx.invitation.updateMany({
        where: { id: invitation.id, version: invitation.version },
        data: {
          acceptedAt: invitation.acceptedAt,
          revokedAt: invitation.revokedAt,
          userId: invitation.userId,
          version: { increment: 1 },
        },
      });
      if (count === 0) throw new ConcurrencyError('Invitation', invitation.id);
      invitation.markPersisted(invitation.version + 1);
    }

    await this.events.publish(invitation.pullEvents());
  }

  async purgeClosedBefore(cutoff: Date): Promise<number> {
    const { count } = await this.txHost.tx.invitation.deleteMany({
      where: {
        OR: [
          { acceptedAt: { lt: cutoff } },
          { revokedAt: { lt: cutoff } },
          { acceptedAt: null, revokedAt: null, expiresAt: { lt: cutoff } },
        ],
      },
    });
    return count;
  }
}
