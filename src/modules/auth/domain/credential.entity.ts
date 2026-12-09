import {
  type AccountLockedPayload,
  AuthEvents,
  type EmailVerifiedPayload,
  type PasswordChangedPayload,
} from '@shared/contracts/auth/auth.events.js';
import { AggregateRoot } from '@shared/domain/aggregate-root.js';
import { createDomainEvent } from '@shared/domain/domain-event.js';

export interface CredentialProps {
  passwordHash: string | null;
  emailVerifiedAt: Date | null;
  failedLoginCount: number;
  lockedUntil: Date | null;
  passwordChangedAt: Date | null;
  createdAt: Date;
}

export interface LockoutPolicy {
  maxAttempts: number;
  lockoutMinutes: number;
}

/**
 * How a user proves who they are with a password, plus the state that
 * protects it (lockout, email verification). Identified by the user id.
 */
export class Credential extends AggregateRoot {
  private constructor(
    userId: string,
    private props: CredentialProps,
    version: number,
  ) {
    super(userId, version);
  }

  static create(
    userId: string,
    input: { passwordHash: string | null; emailVerified: boolean },
    now: Date = new Date(),
  ): Credential {
    return new Credential(
      userId,
      {
        passwordHash: input.passwordHash,
        emailVerifiedAt: input.emailVerified ? now : null,
        failedLoginCount: 0,
        lockedUntil: null,
        passwordChangedAt: input.passwordHash ? now : null,
        createdAt: now,
      },
      0,
    );
  }

  static restore(userId: string, props: CredentialProps, version: number): Credential {
    return new Credential(userId, { ...props }, version);
  }

  get userId(): string {
    return this.id;
  }
  get passwordHash(): string | null {
    return this.props.passwordHash;
  }
  get emailVerifiedAt(): Date | null {
    return this.props.emailVerifiedAt;
  }
  get isEmailVerified(): boolean {
    return this.props.emailVerifiedAt !== null;
  }
  get failedLoginCount(): number {
    return this.props.failedLoginCount;
  }
  get lockedUntil(): Date | null {
    return this.props.lockedUntil;
  }
  get passwordChangedAt(): Date | null {
    return this.props.passwordChangedAt;
  }
  get createdAt(): Date {
    return this.props.createdAt;
  }

  isLocked(now: Date = new Date()): boolean {
    return this.props.lockedUntil !== null && this.props.lockedUntil > now;
  }

  /** Seconds until the lock ends (0 when not locked). */
  lockRemainingSeconds(now: Date = new Date()): number {
    return this.isLocked(now)
      ? Math.ceil((this.props.lockedUntil!.getTime() - now.getTime()) / 1000)
      : 0;
  }

  /** Counts a wrong password; locks the account after `maxAttempts` in a row. */
  recordFailedLogin(policy: LockoutPolicy, now: Date = new Date()): void {
    const attempts = this.props.failedLoginCount + 1;
    if (attempts < policy.maxAttempts) {
      this.props = { ...this.props, failedLoginCount: attempts };
      return;
    }
    const lockedUntil = new Date(now.getTime() + policy.lockoutMinutes * 60_000);
    this.props = { ...this.props, failedLoginCount: 0, lockedUntil };
    this.recordEvent(
      createDomainEvent<AccountLockedPayload>(AuthEvents.accountLocked, this.id, {
        userId: this.id,
        lockedUntil: lockedUntil.toISOString(),
      }),
    );
  }

  /** Clears the failure counter after a correct password. */
  recordSuccessfulLogin(): void {
    if (this.props.failedLoginCount === 0 && this.props.lockedUntil === null) return;
    this.props = { ...this.props, failedLoginCount: 0, lockedUntil: null };
  }

  /** Also lifts a lockout: whoever changes the password owns the account. */
  setPassword(
    passwordHash: string,
    via: PasswordChangedPayload['via'],
    now: Date = new Date(),
  ): void {
    this.props = {
      ...this.props,
      passwordHash,
      passwordChangedAt: now,
      failedLoginCount: 0,
      lockedUntil: null,
    };
    this.recordEvent(
      createDomainEvent<PasswordChangedPayload>(AuthEvents.passwordChanged, this.id, {
        userId: this.id,
        via,
      }),
    );
  }

  /** Transparent re-hash when the hashing parameters were upgraded (no event). */
  upgradePasswordHash(passwordHash: string): void {
    this.props = { ...this.props, passwordHash };
  }

  /**
   * A provider proved who owns the email (OAuth with a verified email). A
   * password set while the email was still unverified may belong to someone
   * else who registered first: drop it. Returns true when it was dropped.
   */
  claimByVerifiedEmailOwner(now: Date = new Date()): boolean {
    if (this.isEmailVerified) return false;
    const dropped = this.props.passwordHash !== null;
    this.props = { ...this.props, passwordHash: null, failedLoginCount: 0, lockedUntil: null };
    this.markEmailVerified(now);
    return dropped;
  }

  markEmailVerified(now: Date = new Date()): void {
    if (this.props.emailVerifiedAt) return;
    this.props = { ...this.props, emailVerifiedAt: now };
    this.recordEvent(
      createDomainEvent<EmailVerifiedPayload>(AuthEvents.emailVerified, this.id, {
        userId: this.id,
      }),
    );
  }
}
