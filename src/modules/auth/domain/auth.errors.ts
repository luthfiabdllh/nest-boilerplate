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

// ─── Two-factor authentication ──────────────────────────────────────────────

export class InvalidMfaChallengeError extends DomainError {
  constructor() {
    super(
      'unauthorized',
      ErrorCode.AUTH_MFA_CHALLENGE_INVALID,
      'This sign-in has expired. Sign in again.',
    );
  }
}

export class InvalidMfaCodeError extends DomainError {
  constructor(attemptsLeft?: number) {
    super(
      'validation',
      ErrorCode.AUTH_MFA_CODE_INVALID,
      'The code is incorrect.',
      attemptsLeft === undefined ? undefined : { attemptsLeft },
    );
  }
}

export class MfaAlreadyEnabledError extends DomainError {
  constructor() {
    super(
      'conflict',
      ErrorCode.AUTH_MFA_ALREADY_ENABLED,
      'Two-factor authentication is already on.',
    );
  }
}

export class MfaNotEnabledError extends DomainError {
  constructor() {
    super('conflict', ErrorCode.AUTH_MFA_NOT_ENABLED, 'Two-factor authentication is not on.');
  }
}

export class MfaRequiredByRoleError extends DomainError {
  constructor() {
    super(
      'forbidden',
      ErrorCode.AUTH_MFA_REQUIRED_BY_ROLE,
      'Your role requires two-factor authentication.',
    );
  }
}

// ─── OAuth ──────────────────────────────────────────────────────────────────

export class OAuthProviderUnavailableError extends DomainError {
  constructor(provider: string) {
    super(
      'not_found',
      ErrorCode.AUTH_OAUTH_PROVIDER_UNAVAILABLE,
      `Sign-in with ${provider} is not available.`,
    );
  }
}

export class OAuthRedirectNotAllowedError extends DomainError {
  constructor() {
    super(
      'validation',
      ErrorCode.AUTH_OAUTH_REDIRECT_NOT_ALLOWED,
      'This redirect URI is not allowed (OAUTH_REDIRECT_URIS).',
    );
  }
}

export class OAuthFailedError extends DomainError {
  constructor() {
    super('unauthorized', ErrorCode.AUTH_OAUTH_FAILED, 'Sign-in with the provider failed.');
  }
}

export class OAuthEmailNotVerifiedError extends DomainError {
  constructor() {
    super(
      'forbidden',
      ErrorCode.AUTH_OAUTH_EMAIL_NOT_VERIFIED,
      'Your email address is not verified with this provider.',
    );
  }
}

export class OAuthNoAccountError extends DomainError {
  constructor() {
    super(
      'forbidden',
      ErrorCode.AUTH_OAUTH_NO_ACCOUNT,
      'No account exists for this email, and sign-up is not open.',
    );
  }
}

export class LastSignInMethodError extends DomainError {
  constructor() {
    super(
      'conflict',
      ErrorCode.AUTH_OAUTH_LAST_SIGN_IN_METHOD,
      'Set a password before unlinking your last sign-in method.',
    );
  }
}
