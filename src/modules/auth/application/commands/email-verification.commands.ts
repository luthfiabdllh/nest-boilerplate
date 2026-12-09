import { Inject } from '@nestjs/common';
import { Command, CommandHandler, type ICommandHandler, QueryBus } from '@nestjs/cqrs';
import { Transactional } from '@nestjs-cls/transactional';
import type { UserDto } from '@shared/contracts/users/user.dto.js';
import { FindUserByEmailQuery } from '@shared/contracts/users/users.contracts.js';
import { hashToken } from '@shared/utils/secure-token.js';
import { InvalidOneTimeTokenError } from '../../domain/auth.errors.js';
import {
  AUTH_EVENT_PUBLISHER,
  type AuthEventPublisher,
  CREDENTIAL_REPOSITORY,
  type CredentialRepository,
  ONE_TIME_TOKEN_REPOSITORY,
  type OneTimeTokenRepository,
} from '../../domain/auth.repositories.js';
import { assertUsable, issueOneTimeToken } from '../../domain/one-time-token.js';
import { AUTH_SETTINGS, type AuthSettings } from '../ports.js';

export class VerifyEmailCommand extends Command<void> {
  constructor(public readonly token: string) {
    super();
  }
}

@CommandHandler(VerifyEmailCommand)
export class VerifyEmailHandler implements ICommandHandler<VerifyEmailCommand> {
  constructor(
    @Inject(CREDENTIAL_REPOSITORY) private readonly credentials: CredentialRepository,
    @Inject(ONE_TIME_TOKEN_REPOSITORY) private readonly tokens: OneTimeTokenRepository,
  ) {}

  @Transactional()
  async execute({ token }: VerifyEmailCommand): Promise<void> {
    const now = new Date();
    const record = await this.tokens.findByHash(hashToken(token));
    assertUsable(record, ['email_verification'], now);
    const credential = await this.credentials.findByUserId(record.userId);
    if (!credential || !(await this.tokens.markUsed(record.id, now))) {
      throw new InvalidOneTimeTokenError();
    }
    credential.markEmailVerified(now);
    await this.credentials.save(credential);
  }
}

export class ResendVerificationEmailCommand extends Command<void> {
  constructor(public readonly email: string) {
    super();
  }
}

/** Always succeeds: the response doesn't reveal whether the email has an account. */
@CommandHandler(ResendVerificationEmailCommand)
export class ResendVerificationEmailHandler implements ICommandHandler<ResendVerificationEmailCommand> {
  constructor(
    private readonly queryBus: QueryBus,
    @Inject(CREDENTIAL_REPOSITORY) private readonly credentials: CredentialRepository,
    @Inject(ONE_TIME_TOKEN_REPOSITORY) private readonly tokens: OneTimeTokenRepository,
    @Inject(AUTH_EVENT_PUBLISHER) private readonly events: AuthEventPublisher,
    @Inject(AUTH_SETTINGS) private readonly settings: AuthSettings,
  ) {}

  async execute({ email }: ResendVerificationEmailCommand): Promise<void> {
    const user = await this.queryBus.execute(new FindUserByEmailQuery(email));
    if (!user || user.status !== 'active') return;
    const credential = await this.credentials.findByUserId(user.id);
    if (credential?.passwordHash && !credential.isEmailVerified) await this.issue(user);
  }

  @Transactional()
  private async issue(user: UserDto): Promise<void> {
    const { record, event } = issueOneTimeToken({
      user,
      purpose: 'email_verification',
      ttlMinutes: this.settings.emailVerificationTtlMinutes,
    });
    await this.tokens.issue(record);
    await this.events.publish([event]);
  }
}
