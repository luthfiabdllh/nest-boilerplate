import { Inject, Logger } from '@nestjs/common';
import { Command, CommandBus, CommandHandler, type ICommandHandler } from '@nestjs/cqrs';
import { Transactional } from '@nestjs-cls/transactional';
import type { UserDto } from '@shared/contracts/users/user.dto.js';
import {
  AcceptInvitationCommand,
  CreateUserCommand,
  DeleteUserAccountCommand,
} from '@shared/contracts/users/users.contracts.js';
import { RegistrationClosedError } from '../../domain/auth.errors.js';
import {
  AUTH_EVENT_PUBLISHER,
  type AuthEventPublisher,
  CREDENTIAL_REPOSITORY,
  type CredentialRepository,
  ONE_TIME_TOKEN_REPOSITORY,
  type OneTimeTokenRepository,
} from '../../domain/auth.repositories.js';
import { Credential } from '../../domain/credential.entity.js';
import { issueOneTimeToken } from '../../domain/one-time-token.js';
import {
  AUTH_SETTINGS,
  type AuthSettings,
  PASSWORD_HASHER,
  type PasswordHasher,
} from '../ports.js';

/**
 * Sign-up spans two modules: `users` creates the profile (its own
 * transaction), then `auth` attaches the credential. If the second step
 * fails, the user is removed again (compensation) — cross-module work never
 * relies on a shared transaction (ADR 0001).
 */
abstract class AccountCreation {
  private readonly logger = new Logger('AccountCreation');

  constructor(
    protected readonly commandBus: CommandBus,
    protected readonly credentials: CredentialRepository,
    protected readonly tokens: OneTimeTokenRepository,
    protected readonly events: AuthEventPublisher,
    protected readonly settings: AuthSettings,
  ) {}

  protected async attachCredential(
    user: UserDto,
    passwordHash: string,
    emailVerified: boolean,
  ): Promise<void> {
    try {
      await this.saveCredential(user, passwordHash, emailVerified);
    } catch (error) {
      this.logger.error(`Credential for new user ${user.id} failed; removing the user`);
      await this.commandBus.execute(new DeleteUserAccountCommand(user.id, 'signup_failed'));
      throw error;
    }
  }

  @Transactional()
  private async saveCredential(user: UserDto, passwordHash: string, emailVerified: boolean) {
    await this.credentials.save(Credential.create(user.id, { passwordHash, emailVerified }));
    if (!emailVerified && this.settings.emailVerificationRequired) {
      const { record, event } = issueOneTimeToken({
        user,
        purpose: 'email_verification',
        ttlMinutes: this.settings.emailVerificationTtlMinutes,
      });
      await this.tokens.issue(record);
      await this.events.publish([event]);
    }
  }
}

// ─── Self sign-up ───────────────────────────────────────────────────────────

export class RegisterCommand extends Command<UserDto> {
  constructor(public readonly input: { name: string; email: string; password: string }) {
    super();
  }
}

/** Allowed only with REGISTRATION_MODE=open. Sends a verification email when required. */
@CommandHandler(RegisterCommand)
export class RegisterHandler extends AccountCreation implements ICommandHandler<RegisterCommand> {
  constructor(
    commandBus: CommandBus,
    @Inject(CREDENTIAL_REPOSITORY) credentials: CredentialRepository,
    @Inject(ONE_TIME_TOKEN_REPOSITORY) tokens: OneTimeTokenRepository,
    @Inject(AUTH_EVENT_PUBLISHER) events: AuthEventPublisher,
    @Inject(AUTH_SETTINGS) settings: AuthSettings,
    @Inject(PASSWORD_HASHER) private readonly hasher: PasswordHasher,
  ) {
    super(commandBus, credentials, tokens, events, settings);
  }

  async execute({ input }: RegisterCommand): Promise<UserDto> {
    const mode = this.settings.registrationMode;
    if (mode !== 'open') throw new RegistrationClosedError(mode);

    const passwordHash = await this.hasher.hash(input.password);
    const user = await this.commandBus.execute(
      new CreateUserCommand({ email: input.email, name: input.name, origin: 'registration' }),
    );
    await this.attachCredential(user, passwordHash, false);
    return user;
  }
}

// ─── Accept invitation ──────────────────────────────────────────────────────

export class AcceptInvitationSignupCommand extends Command<UserDto> {
  constructor(public readonly input: { token: string; name: string; password: string }) {
    super();
  }
}

/** Works in every registration mode. The invitation email proves the address. */
@CommandHandler(AcceptInvitationSignupCommand)
export class AcceptInvitationSignupHandler
  extends AccountCreation
  implements ICommandHandler<AcceptInvitationSignupCommand>
{
  constructor(
    commandBus: CommandBus,
    @Inject(CREDENTIAL_REPOSITORY) credentials: CredentialRepository,
    @Inject(ONE_TIME_TOKEN_REPOSITORY) tokens: OneTimeTokenRepository,
    @Inject(AUTH_EVENT_PUBLISHER) events: AuthEventPublisher,
    @Inject(AUTH_SETTINGS) settings: AuthSettings,
    @Inject(PASSWORD_HASHER) private readonly hasher: PasswordHasher,
  ) {
    super(commandBus, credentials, tokens, events, settings);
  }

  async execute({ input }: AcceptInvitationSignupCommand): Promise<UserDto> {
    const passwordHash = await this.hasher.hash(input.password);
    const user = await this.commandBus.execute(
      new AcceptInvitationCommand({ token: input.token, name: input.name }),
    );
    await this.attachCredential(user, passwordHash, true);
    return user;
  }
}
