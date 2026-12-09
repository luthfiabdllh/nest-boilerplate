import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import type { PrismaTransactionalAdapter } from '@core/database/database.module.js';
import type { OAuthAccountRepository } from '../domain/auth.repositories.js';
import type { OAuthAccountRecord } from '../domain/mfa.js';

/** Owns `auth.oauth_accounts`. */
@Injectable()
export class PrismaOAuthAccountRepository implements OAuthAccountRepository {
  constructor(private readonly txHost: TransactionHost<PrismaTransactionalAdapter>) {}

  find(provider: string, providerUserId: string): Promise<OAuthAccountRecord | null> {
    return this.txHost.tx.oAuthAccount.findUnique({
      where: { provider_providerUserId: { provider, providerUserId } },
    });
  }

  listForUser(userId: string): Promise<OAuthAccountRecord[]> {
    return this.txHost.tx.oAuthAccount.findMany({
      where: { userId },
      orderBy: { createdAt: 'asc' },
    });
  }

  async create(account: OAuthAccountRecord): Promise<void> {
    await this.txHost.tx.oAuthAccount.create({ data: account });
  }

  async touch(id: string, now: Date): Promise<void> {
    await this.txHost.tx.oAuthAccount.update({ where: { id }, data: { lastUsedAt: now } });
  }

  async delete(id: string): Promise<void> {
    await this.txHost.tx.oAuthAccount.deleteMany({ where: { id } });
  }
}
