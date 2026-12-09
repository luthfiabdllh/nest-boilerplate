import { Inject } from '@nestjs/common';
import { Command, CommandHandler, type ICommandHandler, QueryBus } from '@nestjs/cqrs';
import { Transactional } from '@nestjs-cls/transactional';
import { ProvisionCredentialCommand } from '@shared/contracts/auth/auth.contracts.js';
import type { UserDto } from '@shared/contracts/users/user.dto.js';
import { FindUserByEmailQuery, GetUserByIdQuery } from '@shared/contracts/users/users.contracts.js';
import { hashToken } from '@shared/utils/secure-token.js';
import { InvalidCurrentPasswordError, InvalidOneTimeTokenError } from '../../domain/auth.errors.js';
import {
  AUTH_EVENT_PUBLISHER,
  type AuthEventPublisher,
  CREDENTIAL_REPOSITORY,
  type CredentialRepository,
  MFA_REPOSITORY,
  type MfaRepository,
  ONE_TIME_TOKEN_REPOSITORY,
  type OneTimeTokenRepository,
  SESSION_REPOSITORY,
  type SessionRepository,
} from '../../domain/auth.repositories.js';
import { Credential } from '../../domain/credential.entity.js';
import { assertUsable, issueOneTimeToken } from '../../domain/one-time-token.js';
import {
  AUTH_SETTINGS,
  type AuthSettings,
  PASSWORD_HASHER,
  type PasswordHasher,
} from '../ports.js';
import { sessionsRevokedEvent } from './sessions.commands.js';

// ─── Forgot password ────────────────────────────────────────────────────────

export class RequestPasswordResetCommand extends Command<void> {
  constructor(public readonly email: string) {
    super();
  }
}

/**
 * Emails a reset link to active users. Always succeeds, so the response
 * doesn't reveal whether the email has an account.
 */
@CommandHandler(RequestPasswordResetCommand)
export class RequestPasswordResetHandler implements ICommandHandler<RequestPasswordResetCommand> {
  constructor(
    private readonly queryBus: QueryBus,
    @Inject(ONE_TIME_TOKEN_REPOSITORY) private readonly tokens: OneTimeTokenRepository,
    @Inject(AUTH_EVENT_PUBLISHER) private readonly events: AuthEventPublisher,
    @Inject(AUTH_SETTINGS) private readonly settings: AuthSettings,
  ) {}

  async execute({ email }: RequestPasswordResetCommand): Promise<void> {
    const user = await this.queryBus.execute(new FindUserByEmailQuery(email));
    if (user?.status === 'active') await this.issue(user);
  }

  @Transactional()
  private async issue(user: UserDto): Promise<void> {
    const { record, event } = issueOneTimeToken({
      user,
      purpose: 'password_reset',
      ttlMinutes: this.settings.passwordResetTtlMinutes,
    });
    await this.tokens.issue(record);
    await this.events.publish([event]);
  }
}

// ─── First password for admin-created users ─────────────────────────────────

export class StartPasswordSetupCommand extends Command<void> {
  constructor(public readonly userId: string) {
    super();
  }
}

/**
 * Creates the (password-less) credential of a user created by an admin and
 * emails a link to choose a password. Idempotent: run from an outbox consumer.
 */
@CommandHandler(StartPasswordSetupCommand)
export class StartPasswordSetupHandler implements ICommandHandler<StartPasswordSetupCommand> {
  constructor(
    private readonly queryBus: QueryBus,
    @Inject(CREDENTIAL_REPOSITORY) private readonly credentials: CredentialRepository,
    @Inject(ONE_TIME_TOKEN_REPOSITORY) private readonly tokens: OneTimeTokenRepository,
    @Inject(AUTH_EVENT_PUBLISHER) private readonly events: AuthEventPublisher,
    @Inject(AUTH_SETTINGS) private readonly settings: AuthSettings,
  ) {}

  @Transactional()
  async execute({ userId }: StartPasswordSetupCommand): Promise<void> {
    const user = await this.queryBus.execute(new GetUserByIdQuery(userId));
    if (!user) return;
    if (!(await this.credentials.findByUserId(userId))) {
      await this.credentials.save(
        Credential.create(userId, { passwordHash: null, emailVerified: false }),
      );
    }
    const { record, event } = issueOneTimeToken({
      user,
      purpose: 'password_setup',
      // Setup links last as long as invitations-style onboarding needs.
      ttlMinutes: Math.max(this.settings.passwordResetTtlMinutes, 72 * 60),
    });
    await this.tokens.issue(record);
    await this.events.publish([event]);
  }
}

// ─── Reset / set password with an emailed token ─────────────────────────────

export class ResetPasswordCommand extends Command<void> {
  constructor(
    public readonly token: string,
    public readonly password: string,
  ) {
    super();
  }
}

/**
 * Sets the password from a reset or setup link. The link proves the email
 * address, so it is marked verified; every session and trusted device is
 * ended. 2FA stays on: a stolen mailbox alone doesn't get past it.
 */
@CommandHandler(ResetPasswordCommand)
export class ResetPasswordHandler implements ICommandHandler<ResetPasswordCommand> {
  constructor(
    @Inject(CREDENTIAL_REPOSITORY) private readonly credentials: CredentialRepository,
    @Inject(ONE_TIME_TOKEN_REPOSITORY) private readonly tokens: OneTimeTokenRepository,
    @Inject(SESSION_REPOSITORY) private readonly sessions: SessionRepository,
    @Inject(MFA_REPOSITORY) private readonly mfa: MfaRepository,
    @Inject(AUTH_EVENT_PUBLISHER) private readonly events: AuthEventPublisher,
    @Inject(PASSWORD_HASHER) private readonly hasher: PasswordHasher,
  ) {}

  async execute({ token, password }: ResetPasswordCommand): Promise<void> {
    const passwordHash = await this.hasher.hash(password);
    await this.apply(token, passwordHash);
  }

  @Transactional()
  private async apply(token: string, passwordHash: string): Promise<void> {
    const now = new Date();
    const record = await this.tokens.findByHash(hashToken(token));
    assertUsable(record, ['password_reset', 'password_setup'], now);
    if (!(await this.tokens.markUsed(record.id, now))) throw new InvalidOneTimeTokenError();

    const credential =
      (await this.credentials.findByUserId(record.userId)) ??
      Credential.create(record.userId, { passwordHash: null, emailVerified: false }, now);
    credential.setPassword(
      passwordHash,
      record.purpose === 'password_setup' ? 'setup' : 'reset',
      now,
    );
    credential.markEmailVerified(now);
    await this.credentials.save(credential);

    await this.tokens.invalidate(record.userId, record.purpose, now);
    await this.mfa.revokeTrustedDevices(record.userId, now);
    const revoked = await this.sessions.revokeAllForUser(record.userId, 'password_reset', now);
    if (revoked > 0) {
      await this.events.publish([sessionsRevokedEvent(record.userId, 'password_reset', revoked)]);
    }
  }
}

// ─── Change password (signed in) ────────────────────────────────────────────

export class ChangePasswordCommand extends Command<void> {
  constructor(
    public readonly userId: string,
    public readonly sessionId: string | undefined,
    public readonly currentPassword: string,
    public readonly newPassword: string,
  ) {
    super();
  }
}

/** Keeps the current session; ends every other one and forgets trusted devices. */
@CommandHandler(ChangePasswordCommand)
export class ChangePasswordHandler implements ICommandHandler<ChangePasswordCommand> {
  constructor(
    @Inject(CREDENTIAL_REPOSITORY) private readonly credentials: CredentialRepository,
    @Inject(SESSION_REPOSITORY) private readonly sessions: SessionRepository,
    @Inject(MFA_REPOSITORY) private readonly mfa: MfaRepository,
    @Inject(AUTH_EVENT_PUBLISHER) private readonly events: AuthEventPublisher,
    @Inject(PASSWORD_HASHER) private readonly hasher: PasswordHasher,
  ) {}

  async execute(command: ChangePasswordCommand): Promise<void> {
    const credential = await this.credentials.findByUserId(command.userId);
    if (
      !credential?.passwordHash ||
      !(await this.hasher.verify(credential.passwordHash, command.currentPassword))
    ) {
      throw new InvalidCurrentPasswordError();
    }
    const passwordHash = await this.hasher.hash(command.newPassword);
    await this.apply(credential, passwordHash, command);
  }

  @Transactional()
  private async apply(
    credential: Credential,
    passwordHash: string,
    command: ChangePasswordCommand,
  ) {
    const now = new Date();
    credential.setPassword(passwordHash, 'change', now);
    await this.credentials.save(credential);
    await this.mfa.revokeTrustedDevices(command.userId, now);
    const revoked = await this.sessions.revokeAllForUser(
      command.userId,
      'password_changed',
      now,
      command.sessionId,
    );
    if (revoked > 0) {
      await this.events.publish([
        sessionsRevokedEvent(command.userId, 'password_changed', revoked),
      ]);
    }
  }
}

// ─── Provision (contract: seed, tooling) ────────────────────────────────────

@CommandHandler(ProvisionCredentialCommand)
export class ProvisionCredentialHandler implements ICommandHandler<ProvisionCredentialCommand> {
  constructor(
    @Inject(CREDENTIAL_REPOSITORY) private readonly credentials: CredentialRepository,
    @Inject(PASSWORD_HASHER) private readonly hasher: PasswordHasher,
  ) {}

  async execute({ userId, password, options }: ProvisionCredentialCommand): Promise<void> {
    const passwordHash = await this.hasher.hash(password);
    await this.apply(userId, passwordHash, options.emailVerified);
  }

  @Transactional()
  private async apply(userId: string, passwordHash: string, emailVerified: boolean) {
    const existing = await this.credentials.findByUserId(userId);
    const credential =
      existing ?? Credential.create(userId, { passwordHash: null, emailVerified: false });
    credential.setPassword(passwordHash, 'provision');
    if (emailVerified) credential.markEmailVerified();
    await this.credentials.save(credential);
  }
}
