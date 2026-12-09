import type { SessionRevocationReason } from '@shared/contracts/auth/auth.contracts.js';
import type { DomainEvent } from '@shared/domain/domain-event.js';
import type { Credential } from './credential.entity.js';
import type {
  MfaChallengeRecord,
  MfaFactorRecord,
  OAuthAccountRecord,
  TrustedDeviceRecord,
} from './mfa.js';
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

export interface MfaRepository {
  findFactor(userId: string): Promise<MfaFactorRecord | null>;
  /** Insert or replace the user's (pending) factor. */
  saveFactor(factor: MfaFactorRecord): Promise<void>;
  /** Marks a pending factor enabled (keeps its last used step). */
  enableFactor(userId: string, enabledAt: Date): Promise<void>;
  /** Removes the factor and every recovery code. */
  deleteFactor(userId: string): Promise<void>;
  /**
   * Records `step` as used if it is newer than the last accepted one.
   * False when the code was already used (replay).
   */
  useStep(userId: string, step: number): Promise<boolean>;
  replaceRecoveryCodes(userId: string, hashes: string[], now: Date): Promise<void>;
  /** Spends an unused code; false when unknown or already used. */
  useRecoveryCode(userId: string, codeHash: string, now: Date): Promise<boolean>;
  countRecoveryCodes(userId: string): Promise<number>;

  createChallenge(challenge: MfaChallengeRecord): Promise<void>;
  findChallenge(tokenHash: string): Promise<MfaChallengeRecord | null>;
  /** Returns the attempt count after incrementing. */
  recordChallengeFailure(id: string): Promise<number>;
  /** Spends the challenge; false when it was already used. */
  completeChallenge(id: string, now: Date): Promise<boolean>;

  createTrustedDevice(device: TrustedDeviceRecord): Promise<void>;
  isTrustedDevice(userId: string, tokenHash: string, now: Date): Promise<boolean>;
  revokeTrustedDevices(userId: string, now: Date): Promise<void>;
}

export interface OAuthAccountRepository {
  find(provider: string, providerUserId: string): Promise<OAuthAccountRecord | null>;
  listForUser(userId: string): Promise<OAuthAccountRecord[]>;
  create(account: OAuthAccountRecord): Promise<void>;
  touch(id: string, now: Date): Promise<void>;
  delete(id: string): Promise<void>;
}

/** Publishes events that are not recorded by an aggregate (login, revocation). */
export interface AuthEventPublisher {
  publish(events: readonly DomainEvent[]): Promise<void>;
}

export const CREDENTIAL_REPOSITORY = Symbol('CredentialRepository');
export const SESSION_REPOSITORY = Symbol('SessionRepository');
export const ONE_TIME_TOKEN_REPOSITORY = Symbol('OneTimeTokenRepository');
export const AUTH_EVENT_PUBLISHER = Symbol('AuthEventPublisher');
export const MFA_REPOSITORY = Symbol('MfaRepository');
export const OAUTH_ACCOUNT_REPOSITORY = Symbol('OAuthAccountRepository');
