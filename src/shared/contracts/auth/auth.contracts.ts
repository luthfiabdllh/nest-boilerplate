import { Command } from '@nestjs/cqrs';

/**
 * Public API of the `auth` module for other modules (handlers in
 * `src/modules/auth/application`).
 */

export type SessionRevocationReason =
  | 'logout'
  | 'password_changed'
  | 'password_reset'
  | 'user_deactivated'
  | 'user_deleted'
  | 'refresh_token_reuse'
  /** A verified-email owner signed in with OAuth and took over an unverified account. */
  | 'account_claimed'
  | 'admin';

/**
 * Ends every session of a user immediately: their access tokens stop being
 * accepted on the next request and refresh fails. Call it SYNCHRONOUSLY,
 * after your own transaction committed. Returns how many sessions ended.
 */
export class RevokeUserSessionsCommand extends Command<number> {
  constructor(
    public readonly userId: string,
    public readonly reason: SessionRevocationReason,
  ) {
    super();
  }
}

/**
 * Gives a user a password (seed script, tests, provisioning tools). Creates
 * the credential when missing.
 */
export class ProvisionCredentialCommand extends Command<void> {
  constructor(
    public readonly userId: string,
    public readonly password: string,
    public readonly options: { emailVerified: boolean },
  ) {
    super();
  }
}
