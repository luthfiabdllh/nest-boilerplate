import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import type { PrismaTransactionalAdapter } from '@core/database/database.module.js';
import type { SessionRevocationReason } from '@shared/contracts/auth/auth.contracts.js';
import type { SessionRepository } from '../domain/auth.repositories.js';
import type { RefreshTokenRecord, SessionRecord } from '../domain/session.js';

/** Owns `auth.sessions` and `auth.refresh_tokens`. */
@Injectable()
export class PrismaSessionRepository implements SessionRepository {
  constructor(private readonly txHost: TransactionHost<PrismaTransactionalAdapter>) {}

  async create(session: SessionRecord, firstToken: RefreshTokenRecord): Promise<void> {
    await this.txHost.tx.session.create({
      data: { ...session, revokedReason: null, refreshTokens: { create: omitSession(firstToken) } },
    });
  }

  async findById(id: string): Promise<SessionRecord | null> {
    const row = await this.txHost.tx.session.findUnique({ where: { id } });
    return row ? toSession(row) : null;
  }

  async findRefreshToken(tokenHash: string) {
    const row = await this.txHost.tx.refreshToken.findUnique({
      where: { tokenHash },
      include: { session: true },
    });
    if (!row) return null;
    const { session, ...token } = row;
    return { token, session: toSession(session) };
  }

  async markRefreshTokenUsed(tokenId: string, usedAt: Date): Promise<boolean> {
    const { count } = await this.txHost.tx.refreshToken.updateMany({
      where: { id: tokenId, usedAt: null },
      data: { usedAt },
    });
    return count === 1;
  }

  async extend(sessionId: string, next: RefreshTokenRecord, now: Date): Promise<void> {
    await this.txHost.tx.refreshToken.create({ data: next });
    await this.txHost.tx.session.update({
      where: { id: sessionId },
      data: { lastUsedAt: now, expiresAt: next.expiresAt },
    });
  }

  async revoke(sessionId: string, reason: SessionRevocationReason, now: Date): Promise<boolean> {
    const { count } = await this.txHost.tx.session.updateMany({
      where: { id: sessionId, revokedAt: null },
      data: { revokedAt: now, revokedReason: reason },
    });
    return count === 1;
  }

  async revokeAllForUser(
    userId: string,
    reason: SessionRevocationReason,
    now: Date,
    exceptSessionId?: string,
  ): Promise<number> {
    const { count } = await this.txHost.tx.session.updateMany({
      where: {
        userId,
        revokedAt: null,
        expiresAt: { gt: now },
        ...(exceptSessionId ? { id: { not: exceptSessionId } } : {}),
      },
      data: { revokedAt: now, revokedReason: reason },
    });
    return count;
  }
}

function toSession(row: SessionRecord & { revokedReason: string | null }): SessionRecord {
  const { revokedReason: _reason, ...session } = row;
  return session;
}

function omitSession({ sessionId: _sessionId, ...token }: RefreshTokenRecord) {
  return token;
}
