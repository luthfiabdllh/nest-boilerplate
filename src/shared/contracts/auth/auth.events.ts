import type { SessionRevocationReason } from './auth.contracts.js';

/** Outbox topics published by the `auth` module, with their payloads. */
export const AuthEvents = {
  loginSucceeded: 'auth.login-succeeded',
  loginFailed: 'auth.login-failed',
  accountLocked: 'auth.account-locked',
  passwordChanged: 'auth.password-changed',
  passwordResetRequested: 'auth.password-reset-requested',
  emailVerificationRequested: 'auth.email-verification-requested',
  emailVerified: 'auth.email-verified',
  sessionsRevoked: 'auth.sessions-revoked',
  refreshTokenReused: 'auth.refresh-token-reused',
  mfaEnabled: 'auth.mfa-enabled',
  mfaDisabled: 'auth.mfa-disabled',
  mfaVerificationFailed: 'auth.mfa-verification-failed',
  mfaRecoveryCodeUsed: 'auth.mfa-recovery-code-used',
  oauthLinked: 'auth.oauth-linked',
  oauthUnlinked: 'auth.oauth-unlinked',
} as const;

export interface LoginSucceededPayload {
  userId: string;
  sessionId: string;
  method: 'password' | 'oauth';
}

export type LoginFailureReason =
  'invalid_credentials' | 'locked' | 'inactive' | 'email_not_verified';

export interface LoginFailedPayload {
  email: string;
  /** Null when no account exists for the email. */
  userId: string | null;
  reason: LoginFailureReason;
}

export interface AccountLockedPayload {
  userId: string;
  lockedUntil: string;
}

export interface PasswordChangedPayload {
  userId: string;
  via: 'change' | 'reset' | 'setup' | 'provision';
}

export interface PasswordResetRequestedPayload {
  userId: string;
  email: string;
  name: string;
  /** `password_setup`: first password of a user created by an admin. */
  purpose: 'password_reset' | 'password_setup';
  /** Raw one-time token for the email link — never log or persist it. */
  token: string;
  expiresAt: string;
}

export interface EmailVerificationRequestedPayload {
  userId: string;
  email: string;
  name: string;
  /** Raw one-time token for the email link — never log or persist it. */
  token: string;
  expiresAt: string;
}

export interface EmailVerifiedPayload {
  userId: string;
}

export interface SessionsRevokedPayload {
  userId: string;
  reason: SessionRevocationReason;
  count: number;
}

export interface RefreshTokenReusedPayload {
  userId: string;
  sessionId: string;
}

export interface MfaEnabledPayload {
  userId: string;
}

export interface MfaDisabledPayload {
  userId: string;
  /** `admin`: reset by an administrator (actor in the event metadata). */
  by: 'self' | 'admin';
}

export interface MfaVerificationFailedPayload {
  userId: string;
  attempts: number;
  /** The sign-in was abandoned after too many wrong codes. */
  exhausted: boolean;
}

export interface MfaRecoveryCodeUsedPayload {
  userId: string;
  remaining: number;
}

export interface OAuthLinkedPayload {
  userId: string;
  provider: string;
  email: string;
  /** A password set before the email was verified was removed (account claim). */
  unverifiedPasswordRemoved: boolean;
}

export interface OAuthUnlinkedPayload {
  userId: string;
  provider: string;
}
