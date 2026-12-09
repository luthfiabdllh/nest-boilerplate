import {
  AuthEvents,
  type EmailVerificationRequestedPayload,
  type PasswordResetRequestedPayload,
} from '@shared/contracts/auth/auth.events.js';
import { createDomainEvent, type DomainEvent } from '@shared/domain/domain-event.js';
import { newId } from '@shared/utils/id.js';
import { generateSecureToken, hashToken } from '@shared/utils/secure-token.js';
import { InvalidOneTimeTokenError } from './auth.errors.js';

export type OneTimeTokenPurpose = 'password_reset' | 'password_setup' | 'email_verification';

/** Single-use secret sent by email. Stored as a SHA-256 hash only. */
export interface OneTimeTokenRecord {
  id: string;
  userId: string;
  purpose: OneTimeTokenPurpose;
  tokenHash: string;
  expiresAt: Date;
  usedAt: Date | null;
  createdAt: Date;
}

/**
 * Issues a token and the event that makes the notifications module email it
 * (the raw token travels only in that event).
 */
export function issueOneTimeToken(
  input: {
    user: { id: string; email: string; name: string };
    purpose: OneTimeTokenPurpose;
    ttlMinutes: number;
  },
  now: Date = new Date(),
): { record: OneTimeTokenRecord; event: DomainEvent } {
  const token = generateSecureToken();
  const record: OneTimeTokenRecord = {
    id: newId(),
    userId: input.user.id,
    purpose: input.purpose,
    tokenHash: hashToken(token),
    expiresAt: new Date(now.getTime() + input.ttlMinutes * 60_000),
    usedAt: null,
    createdAt: now,
  };
  const common = {
    userId: input.user.id,
    email: input.user.email,
    name: input.user.name,
    token,
    expiresAt: record.expiresAt.toISOString(),
  };
  const event =
    input.purpose === 'email_verification'
      ? createDomainEvent<EmailVerificationRequestedPayload>(
          AuthEvents.emailVerificationRequested,
          input.user.id,
          common,
        )
      : createDomainEvent<PasswordResetRequestedPayload>(
          AuthEvents.passwordResetRequested,
          input.user.id,
          { ...common, purpose: input.purpose },
        );
  return { record, event };
}

/** Throws unless the token is unused, unexpired and of an accepted purpose. */
export function assertUsable(
  record: OneTimeTokenRecord | null,
  purposes: readonly OneTimeTokenPurpose[],
  now: Date = new Date(),
): asserts record is OneTimeTokenRecord {
  if (
    !record ||
    record.usedAt !== null ||
    record.expiresAt <= now ||
    !purposes.includes(record.purpose)
  ) {
    throw new InvalidOneTimeTokenError();
  }
}
