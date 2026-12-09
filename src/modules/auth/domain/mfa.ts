import { randomBytes } from 'node:crypto';
import { newId } from '@shared/utils/id.js';
import { generateSecureToken, hashToken } from '@shared/utils/secure-token.js';

/** Wrong codes allowed per pending sign-in before it is abandoned. */
export const MAX_MFA_ATTEMPTS = 5;
export const RECOVERY_CODE_COUNT = 10;

export interface MfaFactorRecord {
  userId: string;
  secretEncrypted: string;
  /** Null while enrolment is pending. */
  enabledAt: Date | null;
  /** TOTP step of the last accepted code (replay protection). */
  lastUsedStep: number | null;
  createdAt: Date;
}

export type MfaChallengePurpose = 'verify' | 'enroll';
export type SignInMethod = 'password' | 'oauth';

/** A sign-in waiting for its second factor (or a forced 2FA setup). */
export interface MfaChallengeRecord {
  id: string;
  userId: string;
  purpose: MfaChallengePurpose;
  method: SignInMethod;
  tokenHash: string;
  attempts: number;
  expiresAt: Date;
  usedAt: Date | null;
  createdAt: Date;
}

export function newMfaChallenge(
  input: { userId: string; purpose: MfaChallengePurpose; method: SignInMethod; ttlMinutes: number },
  now: Date = new Date(),
): { record: MfaChallengeRecord; token: string } {
  const token = generateSecureToken();
  return {
    token,
    record: {
      id: newId(),
      userId: input.userId,
      purpose: input.purpose,
      method: input.method,
      tokenHash: hashToken(token),
      attempts: 0,
      expiresAt: new Date(now.getTime() + input.ttlMinutes * 60_000),
      usedAt: null,
      createdAt: now,
    },
  };
}

export function isChallengeUsable(
  challenge: MfaChallengeRecord | null,
  purpose: MfaChallengePurpose,
  now: Date = new Date(),
): challenge is MfaChallengeRecord {
  return (
    !!challenge &&
    challenge.purpose === purpose &&
    challenge.usedAt === null &&
    challenge.attempts < MAX_MFA_ATTEMPTS &&
    challenge.expiresAt > now
  );
}

// ─── Recovery codes ─────────────────────────────────────────────────────────

const RECOVERY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O, 1/I

/**
 * Ten single-use codes shown once, as `XXXX-XXXX-XXXX-XXXX` (80 bits each).
 * Only their hashes are stored.
 */
export function generateRecoveryCodes(count = RECOVERY_CODE_COUNT): {
  codes: string[];
  hashes: string[];
} {
  const codes = Array.from({ length: count }, () => {
    const bytes = randomBytes(16);
    const chars = [...bytes].map((byte) => RECOVERY_ALPHABET[byte % RECOVERY_ALPHABET.length]);
    return [0, 4, 8, 12].map((start) => chars.slice(start, start + 4).join('')).join('-');
  });
  return { codes, hashes: codes.map(hashRecoveryCode) };
}

/** Case and dashes don't matter when a user types a code. */
export function hashRecoveryCode(code: string): string {
  return hashToken(code.toUpperCase().replace(/[^A-Z0-9]/g, ''));
}

// ─── Trusted devices ────────────────────────────────────────────────────────

export interface TrustedDeviceRecord {
  id: string;
  userId: string;
  tokenHash: string;
  userAgent: string | null;
  expiresAt: Date;
  revokedAt: Date | null;
  createdAt: Date;
}

export function newTrustedDevice(
  input: { userId: string; days: number; userAgent: string | null },
  now: Date = new Date(),
): { record: TrustedDeviceRecord; token: string } {
  const token = generateSecureToken();
  return {
    token,
    record: {
      id: newId(),
      userId: input.userId,
      tokenHash: hashToken(token),
      userAgent: input.userAgent,
      expiresAt: new Date(now.getTime() + input.days * 86_400_000),
      revokedAt: null,
      createdAt: now,
    },
  };
}

// ─── OAuth ──────────────────────────────────────────────────────────────────

export interface OAuthAccountRecord {
  id: string;
  userId: string;
  provider: string;
  providerUserId: string;
  email: string;
  createdAt: Date;
  lastUsedAt: Date;
}
