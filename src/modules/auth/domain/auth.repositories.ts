import type { SessionRevocationReason } from '@shared/contracts/auth/auth.contracts.js';
import type { DomainEvent } from '@shared/domain/domain-event.js';
import type { Credential } from './credential.entity.js';
import type { OneTimeTokenPurpose, OneTimeTokenRecord } from './one-time-token.js';
import type { RefreshTokenRecord, SessionRecord } from './session.js';

export interface CredentialRepository {
  findByUserId(userId: string): Promise<Credential | null>;
  /** Insert (version 0) or version-checked update; publishes pending events. */
  save(credential: Credential): Promise<void>;
}

export interface SessionRepository {
  create(session: SessionRecord, firstToken: RefreshTokenRecord): Promise<void>;
  findById(id: string): Promise<SessionRecord | null>;
  /** The token and its session, by token hash. */
  findRefreshToken(
    tokenHash: string,
  ): Promise<{ token: RefreshTokenRecord; session: SessionRecord } | null>;
  /**
   * Marks the token spent if it still was unspent. Returns false when a
   * concurrent request spent it first.
   */
  markRefreshTokenUsed(tokenId: string, usedAt: Date): Promise<boolean>;
  /** Adds a successor token and slides the session's expiry. */
  extend(sessionId: string, next: RefreshTokenRecord, now: Date): Promise<void>;
  revoke(sessionId: string, reason: SessionRevocationReason, now: Date): Promise<boolean>;
  /** Revokes every active session of the user, except `exceptSessionId`. Returns the count. */
  revokeAllForUser(
    userId: string,
    reason: SessionRevocationReason,
    now: Date,
    exceptSessionId?: string,
  ): Promise<number>;
}

export interface OneTimeTokenRepository {
  /** Stores the token, invalidating older unused tokens of the same user and purpose. */
  issue(record: OneTimeTokenRecord): Promise<void>;
  findByHash(tokenHash: string): Promise<OneTimeTokenRecord | null>;
  /** Spends the token if unused; false when it was already used. */
  markUsed(id: string, usedAt: Date): Promise<boolean>;
  invalidate(userId: string, purpose: OneTimeTokenPurpose, now: Date): Promise<void>;
}

/** Publishes events that are not recorded by an aggregate (login, revocation). */
export interface AuthEventPublisher {
  publish(events: readonly DomainEvent[]): Promise<void>;
}

export const CREDENTIAL_REPOSITORY = Symbol('CredentialRepository');
export const SESSION_REPOSITORY = Symbol('SessionRepository');
export const ONE_TIME_TOKEN_REPOSITORY = Symbol('OneTimeTokenRepository');
export const AUTH_EVENT_PUBLISHER = Symbol('AuthEventPublisher');
