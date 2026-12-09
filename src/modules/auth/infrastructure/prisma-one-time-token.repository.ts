import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import type { PrismaTransactionalAdapter } from '@core/database/database.module.js';
import type { OneTimeTokenRepository } from '../domain/auth.repositories.js';
import type { OneTimeTokenPurpose, OneTimeTokenRecord } from '../domain/one-time-token.js';

/** Owns `auth.one_time_tokens`. */
@Injectable()
export class PrismaOneTimeTokenRepository implements OneTimeTokenRepository {
  constructor(private readonly txHost: TransactionHost<PrismaTransactionalAdapter>) {}

  async issue(record: OneTimeTokenRecord): Promise<void> {
    // Only the newest link of a kind works.
    await this.invalidate(record.userId, record.purpose, record.createdAt);
    await this.txHost.tx.oneTimeToken.create({ data: record });
  }

  findByHash(tokenHash: string): Promise<OneTimeTokenRecord | null> {
    return this.txHost.tx.oneTimeToken.findUnique({ where: { tokenHash } });
  }

  async markUsed(id: string, usedAt: Date): Promise<boolean> {
    const { count } = await this.txHost.tx.oneTimeToken.updateMany({
      where: { id, usedAt: null },
      data: { usedAt },
    });
    return count === 1;
  }

  async invalidate(userId: string, purpose: OneTimeTokenPurpose, now: Date): Promise<void> {
    await this.txHost.tx.oneTimeToken.updateMany({
      where: { userId, purpose, usedAt: null },
      data: { usedAt: now },
    });
  }
}
