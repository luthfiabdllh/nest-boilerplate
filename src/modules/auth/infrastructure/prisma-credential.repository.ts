import { Inject, Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import type { PrismaTransactionalAdapter } from '@core/database/database.module.js';
import { ConcurrencyError } from '@shared/domain/domain-error.js';
import {
  AUTH_EVENT_PUBLISHER,
  type AuthEventPublisher,
  type CredentialRepository,
} from '../domain/auth.repositories.js';
import { Credential } from '../domain/credential.entity.js';

/** Owns `auth.credentials`. */
@Injectable()
export class PrismaCredentialRepository implements CredentialRepository {
  constructor(
    private readonly txHost: TransactionHost<PrismaTransactionalAdapter>,
    @Inject(AUTH_EVENT_PUBLISHER) private readonly events: AuthEventPublisher,
  ) {}

  async findByUserId(userId: string): Promise<Credential | null> {
    const row = await this.txHost.tx.credential.findUnique({ where: { userId } });
    return row
      ? Credential.restore(
          row.userId,
          {
            passwordHash: row.passwordHash,
            emailVerifiedAt: row.emailVerifiedAt,
            failedLoginCount: row.failedLoginCount,
            lockedUntil: row.lockedUntil,
            passwordChangedAt: row.passwordChangedAt,
            createdAt: row.createdAt,
          },
          row.version,
        )
      : null;
  }

  async save(credential: Credential): Promise<void> {
    const data = {
      passwordHash: credential.passwordHash,
      emailVerifiedAt: credential.emailVerifiedAt,
      failedLoginCount: credential.failedLoginCount,
      lockedUntil: credential.lockedUntil,
      passwordChangedAt: credential.passwordChangedAt,
    };
    if (credential.version === 0) {
      await this.txHost.tx.credential.create({
        data: { ...data, userId: credential.userId, createdAt: credential.createdAt, version: 1 },
      });
      credential.markPersisted(1);
    } else {
      const { count } = await this.txHost.tx.credential.updateMany({
        where: { userId: credential.userId, version: credential.version },
        data: { ...data, version: { increment: 1 } },
      });
      if (count === 0) throw new ConcurrencyError('Credential', credential.userId);
      credential.markPersisted(credential.version + 1);
    }
    await this.events.publish(credential.pullEvents());
  }
}
