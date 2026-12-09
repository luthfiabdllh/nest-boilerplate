import { Inject } from '@nestjs/common';
import { Command, CommandHandler, type ICommandHandler, QueryBus } from '@nestjs/cqrs';
import { Transactional } from '@nestjs-cls/transactional';
import { RevokeUserSessionsCommand } from '@shared/contracts/auth/auth.contracts.js';
import {
  AuthEvents,
  type LoginFailedPayload,
  type LoginFailureReason,
  type RefreshTokenReusedPayload,
  type SessionsRevokedPayload,
} from '@shared/contracts/auth/auth.events.js';
import type { UserDto } from '@shared/contracts/users/user.dto.js';
import { FindUserByEmailQuery, GetUserByIdQuery } from '@shared/contracts/users/users.contracts.js';
import { ConcurrencyError } from '@shared/domain/domain-error.js';
import { createDomainEvent } from '@shared/domain/domain-event.js';
import { hashToken } from '@shared/utils/secure-token.js';
import {
  AccountLockedError,
  EmailNotVerifiedError,
  InvalidCredentialsError,
  InvalidRefreshTokenError,
  RefreshTokenReusedError,
  UserInactiveError,
} from '../../domain/auth.errors.js';
import {
  AUTH_EVENT_PUBLISHER,
  type AuthEventPublisher,
  CREDENTIAL_REPOSITORY,
  type CredentialRepository,
  SESSION_REPOSITORY,
  type SessionRepository,
} from '../../domain/auth.repositories.js';
import type { Credential } from '../../domain/credential.entity.js';
import { decideRefresh, newRefreshToken } from '../../domain/session.js';
import {
  AUTH_SETTINGS,
  type AuthSettings,
  type AuthTokens,
  PASSWORD_HASHER,
  type PasswordHasher,
} from '../ports.js';
import { SessionIssuer } from '../session-issuer.js';
import { SignInFlow, type SignInResult } from '../sign-in-flow.js';

// ─── Login ──────────────────────────────────────────────────────────────────

export class LoginCommand extends Command<SignInResult> {
  constructor(
    public readonly email: string,
    public readonly password: string,
    /** From a previous "remember this device": skips the 2FA code while valid. */
    public readonly trustedDeviceToken?: string,
  ) {
    super();
  }
}

/**
 * Email + password sign-in.
 *
 * Order matters: unknown accounts burn the same hashing time; a locked
 * account is refused before the password is checked; status and email
 * verification are only revealed after a correct password; then 2FA may be
 * required (see SignInFlow). Failures are
 * recorded (lockout counter, audit event) in their own transaction, which
 * commits before the error is thrown.
 */
@CommandHandler(LoginCommand)
export class LoginHandler implements ICommandHandler<LoginCommand> {
  constructor(
    private readonly queryBus: QueryBus,
    @Inject(CREDENTIAL_REPOSITORY) private readonly credentials: CredentialRepository,
    @Inject(PASSWORD_HASHER) private readonly hasher: PasswordHasher,
    @Inject(AUTH_EVENT_PUBLISHER) private readonly events: AuthEventPublisher,
    @Inject(AUTH_SETTINGS) private readonly settings: AuthSettings,
    private readonly signIn: SignInFlow,
  ) {}

  async execute({ email, password, trustedDeviceToken }: LoginCommand): Promise<SignInResult> {
    const user = await this.queryBus.execute(new FindUserByEmailQuery(email));
    const credential = user ? await this.credentials.findByUserId(user.id) : null;

    if (!user || !credential?.passwordHash) {
      await this.hasher.verifyDummy(password);
      await this.recordFailure(email, user?.id ?? null, 'invalid_credentials');
      throw new InvalidCredentialsError();
    }

    const now = new Date();
    if (credential.isLocked(now)) {
      await this.recordFailure(email, user.id, 'locked');
      throw new AccountLockedError(credential.lockRemainingSeconds(now));
    }

    if (!(await this.hasher.verify(credential.passwordHash, password))) {
      const locked = await this.recordWrongPassword(credential, email, now);
      throw locked
        ? new AccountLockedError(credential.lockRemainingSeconds(now))
        : new InvalidCredentialsError();
    }

    if (user.status !== 'active') {
      await this.recordFailure(email, user.id, 'inactive');
      throw new UserInactiveError();
    }
    if (this.settings.emailVerificationRequired && !credential.isEmailVerified) {
      await this.recordFailure(email, user.id, 'email_not_verified');
      throw new EmailNotVerifiedError();
    }

    const upgradedHash = this.hasher.needsRehash(credential.passwordHash)
      ? await this.hasher.hash(password)
      : null;
    return this.succeed(credential, user, upgradedHash, trustedDeviceToken);
  }

  @Transactional()
  private async succeed(
    credential: Credential,
    user: UserDto,
    upgradedHash: string | null,
    trustedDeviceToken: string | undefined,
  ): Promise<SignInResult> {
    const dirty =
      credential.failedLoginCount > 0 || credential.lockedUntil !== null || !!upgradedHash;
    credential.recordSuccessfulLogin();
    if (upgradedHash) credential.upgradePasswordHash(upgradedHash);
    if (dirty) await this.credentials.save(credential);
    // Second factor (or forced 2FA setup) when required, otherwise a session.
    return this.signIn.afterFirstFactor(user, 'password', trustedDeviceToken);
  }

  /** Returns true when this failure locked the account. */
  @Transactional()
  private async recordWrongPassword(credential: Credential, email: string, now: Date) {
    credential.recordFailedLogin(this.settings.lockout, now);
    const locked = credential.isLocked(now);
    try {
      await this.credentials.save(credential);
    } catch (error) {
      // A concurrent failed attempt updated the counter first: one miss is fine.
      if (!(error instanceof ConcurrencyError)) throw error;
    }
    await this.publishFailure(email, credential.userId, locked ? 'locked' : 'invalid_credentials');
    return locked;
  }

  @Transactional()
  private async recordFailure(email: string, userId: string | null, reason: LoginFailureReason) {
    await this.publishFailure(email, userId, reason);
  }

  private publishFailure(email: string, userId: string | null, reason: LoginFailureReason) {
    return this.events.publish([
      createDomainEvent<LoginFailedPayload>(AuthEvents.loginFailed, userId ?? email.toLowerCase(), {
        email: email.toLowerCase(),
        userId,
        reason,
      }),
    ]);
  }
}

// ─── Refresh ────────────────────────────────────────────────────────────────

export class RefreshSessionCommand extends Command<AuthTokens> {
  constructor(public readonly refreshToken: string) {
    super();
  }
}

type RefreshOutcome = { kind: 'ok'; tokens: AuthTokens } | { kind: 'invalid' } | { kind: 'reused' };

/**
 * Refresh-token rotation (ADR 0005): every refresh spends the token and
 * returns a new pair; replaying a spent token outside the grace period
 * revokes the whole session. The access token is re-issued from the CURRENT
 * user (role/name changes apply within one access-token lifetime).
 */
@CommandHandler(RefreshSessionCommand)
export class RefreshSessionHandler implements ICommandHandler<RefreshSessionCommand> {
  constructor(
    private readonly queryBus: QueryBus,
    @Inject(SESSION_REPOSITORY) private readonly sessions: SessionRepository,
    @Inject(AUTH_EVENT_PUBLISHER) private readonly events: AuthEventPublisher,
    @Inject(AUTH_SETTINGS) private readonly settings: AuthSettings,
    private readonly sessionIssuer: SessionIssuer,
  ) {}

  async execute({ refreshToken }: RefreshSessionCommand): Promise<AuthTokens> {
    // Revocations must commit even though the request fails: decide inside
    // the transaction, throw outside of it.
    const outcome = await this.rotate(refreshToken);
    if (outcome.kind === 'reused') throw new RefreshTokenReusedError();
    if (outcome.kind === 'invalid') throw new InvalidRefreshTokenError();
    return outcome.tokens;
  }

  @Transactional()
  private async rotate(raw: string): Promise<RefreshOutcome> {
    const found = await this.sessions.findRefreshToken(hashToken(raw));
    if (!found) return { kind: 'invalid' };
    const { token, session } = found;
    const now = new Date();

    let decision = decideRefresh(token, session, this.settings.refreshReuseGraceSeconds, now);
    if (decision === 'rotate' && !(await this.sessions.markRefreshTokenUsed(token.id, now))) {
      decision = 'grace'; // a parallel request spent it a moment ago
    }
    if (decision === 'invalid') return { kind: 'invalid' };

    if (decision === 'reuse') {
      await this.sessions.revoke(session.id, 'refresh_token_reuse', now);
      await this.events.publish([
        createDomainEvent<RefreshTokenReusedPayload>(
          AuthEvents.refreshTokenReused,
          session.userId,
          {
            userId: session.userId,
            sessionId: session.id,
          },
        ),
      ]);
      return { kind: 'reused' };
    }

    const user = await this.queryBus.execute(new GetUserByIdQuery(session.userId));
    if (!user || user.status !== 'active') {
      await this.sessions.revoke(session.id, user ? 'user_deactivated' : 'user_deleted', now);
      return { kind: 'invalid' };
    }

    const next = newRefreshToken(session.id, this.settings.refreshTokenTtlSeconds, now);
    await this.sessions.extend(session.id, next.record, now);
    const { token: accessToken, expiresIn } = await this.sessionIssuer.issueAccessToken(
      user,
      session.id,
    );
    return { kind: 'ok', tokens: { accessToken, refreshToken: next.token, expiresIn } };
  }
}

// ─── Logout ─────────────────────────────────────────────────────────────────

export class LogoutCommand extends Command<void> {
  constructor(
    public readonly userId: string,
    public readonly sessionId: string,
  ) {
    super();
  }
}

@CommandHandler(LogoutCommand)
export class LogoutHandler implements ICommandHandler<LogoutCommand> {
  constructor(
    @Inject(SESSION_REPOSITORY) private readonly sessions: SessionRepository,
    @Inject(AUTH_EVENT_PUBLISHER) private readonly events: AuthEventPublisher,
  ) {}

  @Transactional()
  async execute({ userId, sessionId }: LogoutCommand): Promise<void> {
    if (await this.sessions.revoke(sessionId, 'logout', new Date())) {
      await this.events.publish([sessionsRevokedEvent(userId, 'logout', 1)]);
    }
  }
}

// ─── Revoke all sessions (contract) ─────────────────────────────────────────

@CommandHandler(RevokeUserSessionsCommand)
export class RevokeUserSessionsHandler implements ICommandHandler<RevokeUserSessionsCommand> {
  constructor(
    @Inject(SESSION_REPOSITORY) private readonly sessions: SessionRepository,
    @Inject(AUTH_EVENT_PUBLISHER) private readonly events: AuthEventPublisher,
  ) {}

  @Transactional()
  async execute({ userId, reason }: RevokeUserSessionsCommand): Promise<number> {
    const count = await this.sessions.revokeAllForUser(userId, reason, new Date());
    if (count > 0) await this.events.publish([sessionsRevokedEvent(userId, reason, count)]);
    return count;
  }
}

export function sessionsRevokedEvent(
  userId: string,
  reason: SessionsRevokedPayload['reason'],
  count: number,
) {
  return createDomainEvent<SessionsRevokedPayload>(AuthEvents.sessionsRevoked, userId, {
    userId,
    reason,
    count,
  });
}
