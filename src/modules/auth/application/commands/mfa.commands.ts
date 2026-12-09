import { Inject } from '@nestjs/common';
import {
  Command,
  CommandHandler,
  type ICommandHandler,
  type IQueryHandler,
  Query,
  QueryBus,
  QueryHandler,
} from '@nestjs/cqrs';
import { Transactional } from '@nestjs-cls/transactional';
import { FieldEncryption } from '@core/security/field-encryption.js';
import {
  AuthEvents,
  type MfaDisabledPayload,
  type MfaEnabledPayload,
  type MfaRecoveryCodeUsedPayload,
  type MfaVerificationFailedPayload,
} from '@shared/contracts/auth/auth.events.js';
import type { UserDto } from '@shared/contracts/users/user.dto.js';
import { GetUserByIdQuery } from '@shared/contracts/users/users.contracts.js';
import { DomainError } from '@shared/domain/domain-error.js';
import { createDomainEvent } from '@shared/domain/domain-event.js';
import { ErrorCode } from '@shared/errors/error-codes.js';
import { hashToken } from '@shared/utils/secure-token.js';
import {
  InvalidCurrentPasswordError,
  InvalidMfaChallengeError,
  InvalidMfaCodeError,
  MfaAlreadyEnabledError,
  MfaNotEnabledError,
  MfaRequiredByRoleError,
  UserInactiveError,
} from '../../domain/auth.errors.js';
import {
  AUTH_EVENT_PUBLISHER,
  type AuthEventPublisher,
  CREDENTIAL_REPOSITORY,
  type CredentialRepository,
  MFA_REPOSITORY,
  type MfaRepository,
  SESSION_REPOSITORY,
  type SessionRepository,
} from '../../domain/auth.repositories.js';
import {
  generateRecoveryCodes,
  hashRecoveryCode,
  isChallengeUsable,
  MAX_MFA_ATTEMPTS,
  type MfaChallengeRecord,
  type MfaFactorRecord,
} from '../../domain/mfa.js';
import {
  AUTH_SETTINGS,
  type AuthSettings,
  PASSWORD_HASHER,
  type PasswordHasher,
  TOTP_SERVICE,
  type TotpService,
} from '../ports.js';
import { SignInFlow, type SignInResult } from '../sign-in-flow.js';
import { sessionsRevokedEvent } from './sessions.commands.js';

/** A code from the authenticator app or one of the recovery codes. */
export interface SecondFactor {
  code?: string;
  recoveryCode?: string;
}

/**
 * Shared 2FA operations. Codes are checked against the decrypted secret;
 * an accepted TOTP step is recorded so the same code never works twice.
 */
abstract class MfaHandlerBase {
  constructor(
    protected readonly mfa: MfaRepository,
    protected readonly totp: TotpService,
    protected readonly encryption: FieldEncryption,
    protected readonly events: AuthEventPublisher,
  ) {}

  /** True when the code (TOTP or recovery) is valid and now spent. */
  protected async checkSecondFactor(
    factor: MfaFactorRecord,
    input: SecondFactor,
    now: Date,
  ): Promise<boolean> {
    if (input.code) {
      const step = this.totp.verify(
        this.encryption.decrypt(factor.secretEncrypted),
        input.code,
        now,
      );
      return step !== null && (await this.mfa.useStep(factor.userId, step));
    }
    if (input.recoveryCode && factor.enabledAt) {
      if (
        !(await this.mfa.useRecoveryCode(factor.userId, hashRecoveryCode(input.recoveryCode), now))
      ) {
        return false;
      }
      const remaining = await this.mfa.countRecoveryCodes(factor.userId);
      await this.events.publish([
        createDomainEvent<MfaRecoveryCodeUsedPayload>(
          AuthEvents.mfaRecoveryCodeUsed,
          factor.userId,
          {
            userId: factor.userId,
            remaining,
          },
        ),
      ]);
      return true;
    }
    return false;
  }

  protected async newRecoveryCodes(userId: string, now: Date): Promise<string[]> {
    const { codes, hashes } = generateRecoveryCodes();
    await this.mfa.replaceRecoveryCodes(userId, hashes, now);
    return codes;
  }
}

// ─── Sign-in: second factor ─────────────────────────────────────────────────

export class VerifyMfaCommand extends Command<SignInResult> {
  constructor(
    public readonly mfaToken: string,
    public readonly factor: SecondFactor,
    public readonly rememberDevice: boolean,
  ) {
    super();
  }
}

type VerifyOutcome =
  | { kind: 'ok'; result: SignInResult }
  | { kind: 'wrong'; attemptsLeft: number }
  | { kind: 'invalid' };

/**
 * Completes a sign-in with a 2FA or recovery code. Each pending sign-in
 * allows MAX_MFA_ATTEMPTS wrong codes, then it must start over (password).
 */
@CommandHandler(VerifyMfaCommand)
export class VerifyMfaHandler extends MfaHandlerBase implements ICommandHandler<VerifyMfaCommand> {
  constructor(
    @Inject(MFA_REPOSITORY) mfa: MfaRepository,
    @Inject(TOTP_SERVICE) totp: TotpService,
    encryption: FieldEncryption,
    @Inject(AUTH_EVENT_PUBLISHER) events: AuthEventPublisher,
    private readonly queryBus: QueryBus,
    private readonly signIn: SignInFlow,
  ) {
    super(mfa, totp, encryption, events);
  }

  async execute(command: VerifyMfaCommand): Promise<SignInResult> {
    // The failed-attempt counter must commit even though the request fails.
    const outcome = await this.verify(command);
    if (outcome.kind === 'invalid') throw new InvalidMfaChallengeError();
    if (outcome.kind === 'wrong') throw new InvalidMfaCodeError(outcome.attemptsLeft);
    return outcome.result;
  }

  @Transactional()
  private async verify({
    mfaToken,
    factor: input,
    rememberDevice,
  }: VerifyMfaCommand): Promise<VerifyOutcome> {
    const now = new Date();
    const challenge = await this.mfa.findChallenge(hashToken(mfaToken));
    if (!isChallengeUsable(challenge, 'verify', now)) return { kind: 'invalid' };
    const factor = await this.mfa.findFactor(challenge.userId);
    if (!factor?.enabledAt) return { kind: 'invalid' };

    if (!(await this.checkSecondFactor(factor, input, now))) {
      const attempts = await this.mfa.recordChallengeFailure(challenge.id);
      await this.events.publish([
        createDomainEvent<MfaVerificationFailedPayload>(
          AuthEvents.mfaVerificationFailed,
          challenge.userId,
          { userId: challenge.userId, attempts, exhausted: attempts >= MAX_MFA_ATTEMPTS },
        ),
      ]);
      return attempts >= MAX_MFA_ATTEMPTS
        ? { kind: 'invalid' }
        : { kind: 'wrong', attemptsLeft: MAX_MFA_ATTEMPTS - attempts };
    }

    const user = await this.activeUser(challenge);
    if (!(await this.mfa.completeChallenge(challenge.id, now))) return { kind: 'invalid' };
    return {
      kind: 'ok',
      result: await this.signIn.authenticate(user, challenge.method, rememberDevice),
    };
  }

  private async activeUser(challenge: MfaChallengeRecord): Promise<UserDto> {
    const user = await this.queryBus.execute(new GetUserByIdQuery(challenge.userId));
    if (!user || user.status !== 'active') throw new UserInactiveError();
    return user;
  }
}

// ─── Enrolment (signed in, or forced at sign-in with an mfaToken) ───────────

/** Whose 2FA is being set up: the signed-in user, or a sign-in in `mfa_setup_required`. */
export type EnrolmentTarget = { userId: string } | { mfaToken: string };

export interface MfaSetup {
  /** Base32 secret, for manual entry. */
  secret: string;
  /** `otpauth://` URI — render as a QR code. */
  otpauthUrl: string;
}

export class StartMfaEnrolmentCommand extends Command<MfaSetup> {
  constructor(public readonly target: EnrolmentTarget) {
    super();
  }
}

export interface MfaEnabledResult {
  /** Shown once. Each works once if the authenticator is lost. */
  recoveryCodes: string[];
  /** Present when enrolment completed a sign-in (mfaToken target). */
  signIn?: SignInResult;
}

export class ConfirmMfaEnrolmentCommand extends Command<MfaEnabledResult> {
  constructor(
    public readonly target: EnrolmentTarget,
    public readonly code: string,
  ) {
    super();
  }
}

abstract class EnrolmentHandlerBase extends MfaHandlerBase {
  constructor(
    mfa: MfaRepository,
    totp: TotpService,
    encryption: FieldEncryption,
    events: AuthEventPublisher,
    protected readonly queryBus: QueryBus,
  ) {
    super(mfa, totp, encryption, events);
  }

  /** Resolves the user, and the pending sign-in when enrolling through one. */
  protected async resolve(
    target: EnrolmentTarget,
    now: Date,
  ): Promise<{ user: UserDto; challenge?: MfaChallengeRecord }> {
    let userId: string;
    let challenge: MfaChallengeRecord | undefined;
    if ('mfaToken' in target) {
      const found = await this.mfa.findChallenge(hashToken(target.mfaToken));
      if (!isChallengeUsable(found, 'enroll', now)) throw new InvalidMfaChallengeError();
      challenge = found;
      userId = found.userId;
    } else {
      userId = target.userId;
    }
    const user = await this.queryBus.execute(new GetUserByIdQuery(userId));
    if (!user || user.status !== 'active') throw new UserInactiveError();
    return { user, challenge };
  }
}

@CommandHandler(StartMfaEnrolmentCommand)
export class StartMfaEnrolmentHandler
  extends EnrolmentHandlerBase
  implements ICommandHandler<StartMfaEnrolmentCommand>
{
  constructor(
    @Inject(MFA_REPOSITORY) mfa: MfaRepository,
    @Inject(TOTP_SERVICE) totp: TotpService,
    encryption: FieldEncryption,
    @Inject(AUTH_EVENT_PUBLISHER) events: AuthEventPublisher,
    queryBus: QueryBus,
  ) {
    super(mfa, totp, encryption, events, queryBus);
  }

  /** (Re)starts enrolment with a fresh secret; the factor stays off until confirmed. */
  @Transactional()
  async execute({ target }: StartMfaEnrolmentCommand): Promise<MfaSetup> {
    const now = new Date();
    const { user } = await this.resolve(target, now);
    if ((await this.mfa.findFactor(user.id))?.enabledAt) throw new MfaAlreadyEnabledError();

    const secret = this.totp.generateSecret();
    await this.mfa.saveFactor({
      userId: user.id,
      secretEncrypted: this.encryption.encrypt(secret),
      enabledAt: null,
      lastUsedStep: null,
      createdAt: now,
    });
    return { secret, otpauthUrl: this.totp.keyUri(secret, user.email) };
  }
}

@CommandHandler(ConfirmMfaEnrolmentCommand)
export class ConfirmMfaEnrolmentHandler
  extends EnrolmentHandlerBase
  implements ICommandHandler<ConfirmMfaEnrolmentCommand>
{
  constructor(
    @Inject(MFA_REPOSITORY) mfa: MfaRepository,
    @Inject(TOTP_SERVICE) totp: TotpService,
    encryption: FieldEncryption,
    @Inject(AUTH_EVENT_PUBLISHER) events: AuthEventPublisher,
    queryBus: QueryBus,
    private readonly signIn: SignInFlow,
  ) {
    super(mfa, totp, encryption, events, queryBus);
  }

  @Transactional()
  async execute({ target, code }: ConfirmMfaEnrolmentCommand): Promise<MfaEnabledResult> {
    const now = new Date();
    const { user, challenge } = await this.resolve(target, now);
    const factor = await this.mfa.findFactor(user.id);
    if (!factor) throw new MfaNotEnabledError();
    if (factor.enabledAt) throw new MfaAlreadyEnabledError();
    if (!(await this.checkSecondFactor(factor, { code }, now))) throw new InvalidMfaCodeError();

    await this.mfa.enableFactor(user.id, now);
    const recoveryCodes = await this.newRecoveryCodes(user.id, now);
    await this.events.publish([
      createDomainEvent<MfaEnabledPayload>(AuthEvents.mfaEnabled, user.id, { userId: user.id }),
    ]);

    if (!challenge) return { recoveryCodes };
    if (!(await this.mfa.completeChallenge(challenge.id, now)))
      throw new InvalidMfaChallengeError();
    return { recoveryCodes, signIn: await this.signIn.authenticate(user, challenge.method) };
  }
}

// ─── Manage (signed in) ─────────────────────────────────────────────────────

export class DisableMfaCommand extends Command<void> {
  constructor(
    public readonly userId: string,
    public readonly role: string,
    public readonly factor: SecondFactor,
    public readonly password?: string,
  ) {
    super();
  }
}

/**
 * Turns 2FA off: needs a current code (or recovery code) and the password
 * when the account has one. Forbidden when the role requires 2FA.
 */
@CommandHandler(DisableMfaCommand)
export class DisableMfaHandler
  extends MfaHandlerBase
  implements ICommandHandler<DisableMfaCommand>
{
  constructor(
    @Inject(MFA_REPOSITORY) mfa: MfaRepository,
    @Inject(TOTP_SERVICE) totp: TotpService,
    encryption: FieldEncryption,
    @Inject(AUTH_EVENT_PUBLISHER) events: AuthEventPublisher,
    @Inject(CREDENTIAL_REPOSITORY) private readonly credentials: CredentialRepository,
    @Inject(PASSWORD_HASHER) private readonly hasher: PasswordHasher,
    @Inject(AUTH_SETTINGS) private readonly settings: AuthSettings,
  ) {
    super(mfa, totp, encryption, events);
  }

  async execute(command: DisableMfaCommand): Promise<void> {
    if (this.settings.mfa.requiredRoles.includes(command.role)) throw new MfaRequiredByRoleError();
    const credential = await this.credentials.findByUserId(command.userId);
    if (
      credential?.passwordHash &&
      !(command.password && (await this.hasher.verify(credential.passwordHash, command.password)))
    ) {
      throw new InvalidCurrentPasswordError();
    }
    await this.disable(command);
  }

  @Transactional()
  private async disable({ userId, factor: input }: DisableMfaCommand): Promise<void> {
    const now = new Date();
    const factor = await this.mfa.findFactor(userId);
    if (!factor?.enabledAt) throw new MfaNotEnabledError();
    if (!(await this.checkSecondFactor(factor, input, now))) throw new InvalidMfaCodeError();

    await this.mfa.deleteFactor(userId);
    await this.mfa.revokeTrustedDevices(userId, now);
    await this.events.publish([
      createDomainEvent<MfaDisabledPayload>(AuthEvents.mfaDisabled, userId, { userId, by: 'self' }),
    ]);
  }
}

export class RegenerateRecoveryCodesCommand extends Command<string[]> {
  constructor(
    public readonly userId: string,
    public readonly code: string,
  ) {
    super();
  }
}

/** New set of recovery codes (the old ones stop working). Needs an authenticator code. */
@CommandHandler(RegenerateRecoveryCodesCommand)
export class RegenerateRecoveryCodesHandler
  extends MfaHandlerBase
  implements ICommandHandler<RegenerateRecoveryCodesCommand>
{
  constructor(
    @Inject(MFA_REPOSITORY) mfa: MfaRepository,
    @Inject(TOTP_SERVICE) totp: TotpService,
    encryption: FieldEncryption,
    @Inject(AUTH_EVENT_PUBLISHER) events: AuthEventPublisher,
  ) {
    super(mfa, totp, encryption, events);
  }

  @Transactional()
  async execute({ userId, code }: RegenerateRecoveryCodesCommand): Promise<string[]> {
    const now = new Date();
    const factor = await this.mfa.findFactor(userId);
    if (!factor?.enabledAt) throw new MfaNotEnabledError();
    if (!(await this.checkSecondFactor(factor, { code }, now))) throw new InvalidMfaCodeError();
    return this.newRecoveryCodes(userId, now);
  }
}

// ─── Admin reset (lost device and recovery codes) ───────────────────────────

export class ResetUserMfaCommand extends Command<void> {
  constructor(
    public readonly userId: string,
    public readonly actorId: string,
  ) {
    super();
  }
}

export class CannotResetOwnMfaError extends DomainError {
  constructor() {
    super(
      'forbidden',
      ErrorCode.USER_CANNOT_MODIFY_SELF,
      'You cannot reset your own two-factor authentication.',
    );
  }
}

/**
 * Turns off another user's 2FA and signs them out everywhere. If their role
 * requires 2FA, they set it up again at the next sign-in.
 */
@CommandHandler(ResetUserMfaCommand)
export class ResetUserMfaHandler implements ICommandHandler<ResetUserMfaCommand> {
  constructor(
    @Inject(MFA_REPOSITORY) private readonly mfa: MfaRepository,
    @Inject(SESSION_REPOSITORY) private readonly sessions: SessionRepository,
    @Inject(AUTH_EVENT_PUBLISHER) private readonly events: AuthEventPublisher,
  ) {}

  @Transactional()
  async execute({ userId, actorId }: ResetUserMfaCommand): Promise<void> {
    if (userId === actorId) throw new CannotResetOwnMfaError();
    if (!(await this.mfa.findFactor(userId))) throw new MfaNotEnabledError();

    const now = new Date();
    await this.mfa.deleteFactor(userId);
    await this.mfa.revokeTrustedDevices(userId, now);
    const revoked = await this.sessions.revokeAllForUser(userId, 'admin', now);
    await this.events.publish([
      createDomainEvent<MfaDisabledPayload>(AuthEvents.mfaDisabled, userId, {
        userId,
        by: 'admin',
      }),
      ...(revoked > 0 ? [sessionsRevokedEvent(userId, 'admin', revoked)] : []),
    ]);
  }
}

// ─── Status ─────────────────────────────────────────────────────────────────

export interface MfaStatus {
  enabled: boolean;
  enabledAt: string | null;
  /** The role requires 2FA (it cannot be turned off). */
  required: boolean;
  recoveryCodesRemaining: number;
}

export class GetMfaStatusQuery extends Query<MfaStatus> {
  constructor(
    public readonly userId: string,
    public readonly role: string,
  ) {
    super();
  }
}

@QueryHandler(GetMfaStatusQuery)
export class GetMfaStatusHandler implements IQueryHandler<GetMfaStatusQuery> {
  constructor(
    @Inject(MFA_REPOSITORY) private readonly mfa: MfaRepository,
    @Inject(AUTH_SETTINGS) private readonly settings: AuthSettings,
  ) {}

  async execute({ userId, role }: GetMfaStatusQuery): Promise<MfaStatus> {
    const factor = await this.mfa.findFactor(userId);
    const enabled = !!factor?.enabledAt;
    return {
      enabled,
      enabledAt: factor?.enabledAt?.toISOString() ?? null,
      required: this.settings.mfa.requiredRoles.includes(role),
      recoveryCodesRemaining: enabled ? await this.mfa.countRecoveryCodes(userId) : 0,
    };
  }
}
