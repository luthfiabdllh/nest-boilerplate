import { Inject, Logger } from '@nestjs/common';
import {
  Command,
  CommandBus,
  CommandHandler,
  type ICommandHandler,
  type IQueryHandler,
  Query,
  QueryBus,
  QueryHandler,
} from '@nestjs/cqrs';
import { Transactional } from '@nestjs-cls/transactional';
import {
  AuthEvents,
  type OAuthLinkedPayload,
  type OAuthUnlinkedPayload,
} from '@shared/contracts/auth/auth.events.js';
import type { UserDto } from '@shared/contracts/users/user.dto.js';
import {
  AcceptInvitationByEmailCommand,
  CreateUserCommand,
  DeleteUserAccountCommand,
  FindUserByEmailQuery,
  GetUserByIdQuery,
} from '@shared/contracts/users/users.contracts.js';
import { DomainError, NotFoundError } from '@shared/domain/domain-error.js';
import { createDomainEvent } from '@shared/domain/domain-event.js';
import { ErrorCode } from '@shared/errors/error-codes.js';
import { newId } from '@shared/utils/id.js';
import {
  LastSignInMethodError,
  OAuthEmailNotVerifiedError,
  OAuthFailedError,
  OAuthNoAccountError,
  OAuthProviderUnavailableError,
  OAuthRedirectNotAllowedError,
  UserInactiveError,
} from '../../domain/auth.errors.js';
import {
  AUTH_EVENT_PUBLISHER,
  type AuthEventPublisher,
  CREDENTIAL_REPOSITORY,
  type CredentialRepository,
  OAUTH_ACCOUNT_REPOSITORY,
  type OAuthAccountRepository,
  SESSION_REPOSITORY,
  type SessionRepository,
} from '../../domain/auth.repositories.js';
import { Credential } from '../../domain/credential.entity.js';
import {
  AUTH_SETTINGS,
  type AuthSettings,
  OAUTH_PROVIDERS,
  type OAuthProfile,
  type OAuthProvider,
} from '../ports.js';
import { SignInFlow, type SignInResult } from '../sign-in-flow.js';
import { sessionsRevokedEvent } from './sessions.commands.js';

// ─── Sign in ────────────────────────────────────────────────────────────────

export class OAuthSignInCommand extends Command<SignInResult> {
  constructor(
    public readonly provider: string,
    public readonly input: {
      code: string;
      codeVerifier: string;
      redirectUri: string;
      nonce?: string;
    },
    public readonly trustedDeviceToken?: string,
  ) {
    super();
  }
}

/**
 * Sign-in with an external provider. The frontend ran the redirect (state +
 * PKCE); this exchanges the code and signs the user in:
 *
 * 1. a linked identity → its user;
 * 2. a verified email matching an account → link it (auto-link);
 * 3. otherwise create an account per REGISTRATION_MODE (open: sign-up,
 *    invite: only with a pending invitation, closed: refused).
 *
 * 2FA applies as with passwords.
 */
@CommandHandler(OAuthSignInCommand)
export class OAuthSignInHandler implements ICommandHandler<OAuthSignInCommand> {
  private readonly logger = new Logger(OAuthSignInHandler.name);

  constructor(
    @Inject(OAUTH_PROVIDERS) private readonly providers: OAuthProvider[],
    @Inject(OAUTH_ACCOUNT_REPOSITORY) private readonly accounts: OAuthAccountRepository,
    @Inject(CREDENTIAL_REPOSITORY) private readonly credentials: CredentialRepository,
    @Inject(SESSION_REPOSITORY) private readonly sessions: SessionRepository,
    @Inject(AUTH_EVENT_PUBLISHER) private readonly events: AuthEventPublisher,
    @Inject(AUTH_SETTINGS) private readonly settings: AuthSettings,
    private readonly queryBus: QueryBus,
    private readonly commandBus: CommandBus,
    private readonly signIn: SignInFlow,
  ) {}

  async execute({ provider: name, input, trustedDeviceToken }: OAuthSignInCommand) {
    const provider = this.providers.find((p) => p.name === name && p.enabled);
    if (!provider) throw new OAuthProviderUnavailableError(name);
    if (!this.settings.oauthRedirectUris.includes(input.redirectUri)) {
      throw new OAuthRedirectNotAllowedError();
    }

    let profile: OAuthProfile;
    try {
      profile = await provider.exchange(input);
    } catch (error) {
      if (error instanceof DomainError) throw error;
      this.logger.warn(`OAuth code exchange with ${name} failed: ${String(error)}`);
      throw new OAuthFailedError();
    }

    const user = await this.resolveUser(name, profile);
    if (user.status !== 'active') throw new UserInactiveError();
    return this.finish(user, name, profile, trustedDeviceToken);
  }

  private async resolveUser(provider: string, profile: OAuthProfile): Promise<UserDto> {
    const linked = await this.accounts.find(provider, profile.subject);
    if (linked) {
      const user = await this.queryBus.execute(new GetUserByIdQuery(linked.userId));
      if (user) return user;
      await this.accounts.delete(linked.id); // its user was deleted
    }

    if (!profile.emailVerified) throw new OAuthEmailNotVerifiedError();
    const existing = await this.queryBus.execute(new FindUserByEmailQuery(profile.email));
    if (existing) {
      await this.link(existing, provider, profile);
      return existing;
    }

    const created = await this.createUser(profile);
    try {
      await this.link(created, provider, profile);
    } catch (error) {
      await this.commandBus.execute(new DeleteUserAccountCommand(created.id, 'signup_failed'));
      throw error;
    }
    return created;
  }

  private async createUser(profile: OAuthProfile): Promise<UserDto> {
    const name = displayName(profile);
    switch (this.settings.registrationMode) {
      case 'open':
        return this.commandBus.execute(
          new CreateUserCommand({ email: profile.email, name, origin: 'oauth' }),
        );
      case 'invite':
        try {
          return await this.commandBus.execute(
            new AcceptInvitationByEmailCommand({ email: profile.email, name }),
          );
        } catch (error) {
          if (error instanceof DomainError && error.code === ErrorCode.INVITATION_INVALID) {
            throw new OAuthNoAccountError();
          }
          throw error;
        }
      case 'closed':
        throw new OAuthNoAccountError();
    }
  }

  /**
   * Links the identity. The provider proved the email, so the credential is
   * marked verified — and a password set while the email was unverified is
   * dropped (it may belong to someone who registered with this email first).
   */
  @Transactional()
  private async link(user: UserDto, provider: string, profile: OAuthProfile): Promise<void> {
    const now = new Date();
    let credential = await this.credentials.findByUserId(user.id);
    let dropped = false;
    if (!credential) {
      credential = Credential.create(user.id, { passwordHash: null, emailVerified: true }, now);
    } else {
      dropped = credential.claimByVerifiedEmailOwner(now);
    }
    await this.credentials.save(credential);
    if (dropped) {
      const revoked = await this.sessions.revokeAllForUser(user.id, 'account_claimed', now);
      if (revoked > 0)
        await this.events.publish([sessionsRevokedEvent(user.id, 'account_claimed', revoked)]);
    }

    await this.accounts.create({
      id: newId(),
      userId: user.id,
      provider,
      providerUserId: profile.subject,
      email: profile.email,
      createdAt: now,
      lastUsedAt: now,
    });
    await this.events.publish([
      createDomainEvent<OAuthLinkedPayload>(AuthEvents.oauthLinked, user.id, {
        userId: user.id,
        provider,
        email: profile.email,
        unverifiedPasswordRemoved: dropped,
      }),
    ]);
  }

  @Transactional()
  private async finish(
    user: UserDto,
    provider: string,
    profile: OAuthProfile,
    trustedDeviceToken?: string,
  ): Promise<SignInResult> {
    const account = await this.accounts.find(provider, profile.subject);
    if (account) await this.accounts.touch(account.id, new Date());
    return this.signIn.afterFirstFactor(user, 'oauth', trustedDeviceToken);
  }
}

function displayName(profile: OAuthProfile): string {
  const name = profile.name?.trim() ?? '';
  return (name.length >= 2 ? name : profile.email).slice(0, 100);
}

// ─── Linked accounts ────────────────────────────────────────────────────────

export interface LinkedAccountDto {
  id: string;
  provider: string;
  email: string;
  createdAt: string;
  lastUsedAt: string;
}

export class ListLinkedAccountsQuery extends Query<LinkedAccountDto[]> {
  constructor(public readonly userId: string) {
    super();
  }
}

@QueryHandler(ListLinkedAccountsQuery)
export class ListLinkedAccountsHandler implements IQueryHandler<ListLinkedAccountsQuery> {
  constructor(
    @Inject(OAUTH_ACCOUNT_REPOSITORY) private readonly accounts: OAuthAccountRepository,
  ) {}

  async execute({ userId }: ListLinkedAccountsQuery): Promise<LinkedAccountDto[]> {
    return (await this.accounts.listForUser(userId)).map((account) => ({
      id: account.id,
      provider: account.provider,
      email: account.email,
      createdAt: account.createdAt.toISOString(),
      lastUsedAt: account.lastUsedAt.toISOString(),
    }));
  }
}

export class UnlinkAccountCommand extends Command<void> {
  constructor(
    public readonly userId: string,
    public readonly accountId: string,
  ) {
    super();
  }
}

/** Refused when it would leave the user without a password or another linked identity. */
@CommandHandler(UnlinkAccountCommand)
export class UnlinkAccountHandler implements ICommandHandler<UnlinkAccountCommand> {
  constructor(
    @Inject(OAUTH_ACCOUNT_REPOSITORY) private readonly accounts: OAuthAccountRepository,
    @Inject(CREDENTIAL_REPOSITORY) private readonly credentials: CredentialRepository,
    @Inject(AUTH_EVENT_PUBLISHER) private readonly events: AuthEventPublisher,
  ) {}

  @Transactional()
  async execute({ userId, accountId }: UnlinkAccountCommand): Promise<void> {
    const all = await this.accounts.listForUser(userId);
    const account = all.find((a) => a.id === accountId);
    if (!account) throw new NotFoundError('Linked account', accountId);

    const hasPassword = !!(await this.credentials.findByUserId(userId))?.passwordHash;
    if (!hasPassword && all.length === 1) throw new LastSignInMethodError();

    await this.accounts.delete(account.id);
    await this.events.publish([
      createDomainEvent<OAuthUnlinkedPayload>(AuthEvents.oauthUnlinked, userId, {
        userId,
        provider: account.provider,
      }),
    ]);
  }
}
