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

  // ── audit ──────────────────────────────────────────────────────────────────
  AUDIT_INVALID_CURSOR: 'AUDIT_INVALID_CURSOR',
} as const;

export type ErrorCode = (typeof ErrorCode)[keyof typeof ErrorCode];
