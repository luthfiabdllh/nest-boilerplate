import { newId } from '@shared/utils/id.js';
import { generateSecureToken, hashToken } from '@shared/utils/secure-token.js';

/** A signed-in device; its id is the `sid` claim and the refresh-token family. */
export interface SessionRecord {
  id: string;
  userId: string;
  expiresAt: Date;
  lastUsedAt: Date;
  revokedAt: Date | null;
  ip: string | null;
  userAgent: string | null;
  createdAt: Date;
}

export interface RefreshTokenRecord {
  id: string;
  sessionId: string;
  tokenHash: string;
  expiresAt: Date;
  usedAt: Date | null;
  createdAt: Date;
}

export function isSessionActive(session: SessionRecord, now: Date = new Date()): boolean {
  return session.revokedAt === null && session.expiresAt > now;
}

/** A new refresh token for a session; the raw token goes to the client only. */
export function newRefreshToken(
  sessionId: string,
  ttlSeconds: number,
  now: Date = new Date(),
): { record: RefreshTokenRecord; token: string } {
  const token = generateSecureToken();
  return {
    token,
    record: {
      id: newId(),
      sessionId,
      tokenHash: hashToken(token),
      expiresAt: new Date(now.getTime() + ttlSeconds * 1000),
      usedAt: null,
      createdAt: now,
    },
  };
}

export type RefreshDecision =
  /** Fresh token: spend it and issue its successor. */
  | 'rotate'
  /**
   * Spent a moment ago (parallel requests, e.g. two tabs refreshing at once):
   * issue another successor instead of treating it as theft.
   */
  | 'grace'
  /** Spent earlier: likely stolen. Revoke the whole session. */
  | 'reuse'
  /** Expired, or the session is revoked/expired. */
  | 'invalid';

/**
 * Refresh-token rotation with reuse detection and a grace period
 * (REFRESH_REUSE_GRACE_SECONDS). Pure: persistence applies the decision.
 */
export function decideRefresh(
  token: RefreshTokenRecord,
  session: SessionRecord,
  graceSeconds: number,
  now: Date = new Date(),
): RefreshDecision {
  if (!isSessionActive(session, now) || token.expiresAt <= now) return 'invalid';
  if (token.usedAt === null) return 'rotate';
  return now.getTime() - token.usedAt.getTime() <= graceSeconds * 1000 ? 'grace' : 'reuse';
}
