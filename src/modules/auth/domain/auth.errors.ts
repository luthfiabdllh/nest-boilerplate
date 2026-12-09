import { DomainError } from '@shared/domain/domain-error.js';
import { ErrorCode } from '@shared/errors/error-codes.js';

export class InvalidCredentialsError extends DomainError {
  constructor() {
    super('unauthorized', ErrorCode.AUTH_INVALID_CREDENTIALS, 'Invalid email or password.');
  }
}

export class AccountLockedError extends DomainError {
  constructor(retryAfterSeconds: number) {
    super(
      'locked',
      ErrorCode.AUTH_ACCOUNT_LOCKED,
      'Too many failed sign-in attempts. Try again later or reset your password.',
      { retryAfterSeconds },
    );
  }
}

export class UserInactiveError extends DomainError {
  constructor() {
    super('forbidden', ErrorCode.AUTH_USER_INACTIVE, 'This account has been deactivated.');
  }
}

export class EmailNotVerifiedError extends DomainError {
  constructor() {
    super(
      'forbidden',
      ErrorCode.AUTH_EMAIL_NOT_VERIFIED,
      'Please verify your email address before signing in.',
    );
  }
}

export class InvalidRefreshTokenError extends DomainError {
  constructor() {
    super(
      'unauthorized',
      ErrorCode.AUTH_REFRESH_INVALID,
      'Your session has expired. Sign in again.',
    );
  }
}

export class RefreshTokenReusedError extends DomainError {
  constructor() {
    super(
      'unauthorized',
      ErrorCode.AUTH_REFRESH_REUSED,
      'This session was ended for your security. Sign in again.',
    );
  }
}

export class RegistrationClosedError extends DomainError {
  constructor(mode: 'invite' | 'closed') {
    super(
      'forbidden',
      mode === 'invite'
        ? ErrorCode.AUTH_REGISTRATION_INVITE_ONLY
        : ErrorCode.AUTH_REGISTRATION_CLOSED,
      mode === 'invite'
        ? 'Sign-up is by invitation only.'
        : 'Sign-up is closed. Ask an administrator for an account.',
    );
  }
}

/** Unknown, expired, used or wrong-purpose email link token. */
export class InvalidOneTimeTokenError extends DomainError {
  constructor() {
    super('validation', ErrorCode.AUTH_TOKEN_INVALID, 'This link is invalid or has expired.');
  }
}

export class InvalidCurrentPasswordError extends DomainError {
  constructor() {
    super('validation', ErrorCode.AUTH_INVALID_CURRENT_PASSWORD, 'Current password is incorrect.', [
      { path: 'currentPassword', message: 'Current password is incorrect.' },
    ]);
  }
}
