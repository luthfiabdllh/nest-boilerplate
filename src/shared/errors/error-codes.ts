/**
 * Stable, machine-readable error codes returned in `error.code`.
 *
 * These are part of the API contract with the frontend: never rename or reuse
 * a code. Messages are English and may change; clients should switch on codes.
 * Module-specific codes are added here (grouped by module) so the full list
 * stays discoverable.
 */
export const ErrorCode = {
  // ── Generic ────────────────────────────────────────────────────────────────
  INTERNAL_ERROR: 'INTERNAL_ERROR',
  BAD_REQUEST: 'BAD_REQUEST',
  VALIDATION_FAILED: 'VALIDATION_FAILED',
  UNAUTHORIZED: 'UNAUTHORIZED',
  FORBIDDEN: 'FORBIDDEN',
  NOT_FOUND: 'NOT_FOUND',
  ROUTE_NOT_FOUND: 'ROUTE_NOT_FOUND',
  METHOD_NOT_ALLOWED: 'METHOD_NOT_ALLOWED',
  CONFLICT: 'CONFLICT',
  PAYLOAD_TOO_LARGE: 'PAYLOAD_TOO_LARGE',
  UNSUPPORTED_MEDIA_TYPE: 'UNSUPPORTED_MEDIA_TYPE',
  RATE_LIMITED: 'RATE_LIMITED',
  SERVICE_UNAVAILABLE: 'SERVICE_UNAVAILABLE',

  // ── Concurrency (optimistic locking) ───────────────────────────────────────
  VERSION_REQUIRED: 'VERSION_REQUIRED',
  CONCURRENCY_CONFLICT: 'CONCURRENCY_CONFLICT',

  // ── users ──────────────────────────────────────────────────────────────────
  USER_NOT_FOUND: 'USER_NOT_FOUND',
  USER_EMAIL_TAKEN: 'USER_EMAIL_TAKEN',
  /** Admins cannot delete, deactivate or change the role of their own account. */
  USER_CANNOT_MODIFY_SELF: 'USER_CANNOT_MODIFY_SELF',
  USER_DELETED: 'USER_DELETED',
  INVITATION_NOT_FOUND: 'INVITATION_NOT_FOUND',
  /** Unknown, expired, revoked or already used invitation token (deliberately not distinguished). */
  INVITATION_INVALID: 'INVITATION_INVALID',

  // ── auth ───────────────────────────────────────────────────────────────────
  /** Wrong email or password (deliberately not distinguished). */
  AUTH_INVALID_CREDENTIALS: 'AUTH_INVALID_CREDENTIALS',
  /** Too many failed sign-ins; `details.retryAfterSeconds`. */
  AUTH_ACCOUNT_LOCKED: 'AUTH_ACCOUNT_LOCKED',
  AUTH_USER_INACTIVE: 'AUTH_USER_INACTIVE',
  AUTH_EMAIL_NOT_VERIFIED: 'AUTH_EMAIL_NOT_VERIFIED',
  /** Unknown, expired or revoked refresh token / session. */
  AUTH_REFRESH_INVALID: 'AUTH_REFRESH_INVALID',
  /** A spent refresh token was replayed: the whole session was revoked. */
  AUTH_REFRESH_REUSED: 'AUTH_REFRESH_REUSED',
  AUTH_REGISTRATION_CLOSED: 'AUTH_REGISTRATION_CLOSED',
  AUTH_REGISTRATION_INVITE_ONLY: 'AUTH_REGISTRATION_INVITE_ONLY',
  /** Unknown, expired or used email link token (reset, setup, verification). */
  AUTH_TOKEN_INVALID: 'AUTH_TOKEN_INVALID',
  AUTH_INVALID_CURRENT_PASSWORD: 'AUTH_INVALID_CURRENT_PASSWORD',
  /** Unknown, expired, used or exhausted `mfaToken`: sign in again. */
  AUTH_MFA_CHALLENGE_INVALID: 'AUTH_MFA_CHALLENGE_INVALID',
  /** Wrong 2FA or recovery code; `details.attemptsLeft`. */
  AUTH_MFA_CODE_INVALID: 'AUTH_MFA_CODE_INVALID',
  AUTH_MFA_ALREADY_ENABLED: 'AUTH_MFA_ALREADY_ENABLED',
  AUTH_MFA_NOT_ENABLED: 'AUTH_MFA_NOT_ENABLED',
  /** 2FA cannot be turned off: the user's role requires it (MFA_REQUIRED_ROLES). */
  AUTH_MFA_REQUIRED_BY_ROLE: 'AUTH_MFA_REQUIRED_BY_ROLE',
  AUTH_OAUTH_PROVIDER_UNAVAILABLE: 'AUTH_OAUTH_PROVIDER_UNAVAILABLE',
  AUTH_OAUTH_REDIRECT_NOT_ALLOWED: 'AUTH_OAUTH_REDIRECT_NOT_ALLOWED',
  /** The provider rejected the code or returned an invalid ID token. */
  AUTH_OAUTH_FAILED: 'AUTH_OAUTH_FAILED',
  AUTH_OAUTH_EMAIL_NOT_VERIFIED: 'AUTH_OAUTH_EMAIL_NOT_VERIFIED',
  /** No account for this identity and sign-up is not allowed (REGISTRATION_MODE). */
  AUTH_OAUTH_NO_ACCOUNT: 'AUTH_OAUTH_NO_ACCOUNT',
  /** Unlinking would leave the account without any way to sign in. */
  AUTH_OAUTH_LAST_SIGN_IN_METHOD: 'AUTH_OAUTH_LAST_SIGN_IN_METHOD',

  // ── Leads ──────────────────────────────────────────────────────────────────
  LEAD_NOT_FOUND: 'LEAD_NOT_FOUND',
  /** A machine-to-machine endpoint called without a valid `X-Api-Key`. */
  API_KEY_INVALID: 'API_KEY_INVALID',
  // generator:error-codes

  // ── audit ──────────────────────────────────────────────────────────────────
  AUDIT_INVALID_CURSOR: 'AUDIT_INVALID_CURSOR',
} as const;

export type ErrorCode = (typeof ErrorCode)[keyof typeof ErrorCode];
