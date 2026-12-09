import { Inject, Injectable } from '@nestjs/common';
import { RequestContext } from '@core/context/request-context.js';
import type { UserDto } from '@shared/contracts/users/user.dto.js';
import { hashToken } from '@shared/utils/secure-token.js';
import { MFA_REPOSITORY, type MfaRepository } from '../domain/auth.repositories.js';
import { newMfaChallenge, newTrustedDevice, type SignInMethod } from '../domain/mfa.js';
import { AUTH_SETTINGS, type AuthSettings, type AuthTokens } from './ports.js';
import { SessionIssuer } from './session-issuer.js';

/**
 * What every sign-in endpoint returns (password, OAuth, 2FA steps):
 * - `authenticated`       tokens + user (and a trusted-device token when asked)
 * - `mfa_required`        enter a 2FA or recovery code with `mfaToken`
 * - `mfa_setup_required`  the role requires 2FA: set it up with `mfaToken`
 */
export type SignInResult =
  | (AuthTokens & {
      status: 'authenticated';
      user: UserDto;
      /** Present when "remember this device" was requested: store it, send it with the next login. */
      trustedDeviceToken?: string;
    })
  | { status: 'mfa_required' | 'mfa_setup_required'; mfaToken: string; expiresIn: number };

/**
 * The step after the first factor (password or OAuth) succeeded. Call it
 * inside a transaction.
 */
@Injectable()
export class SignInFlow {
  constructor(
    @Inject(MFA_REPOSITORY) private readonly mfa: MfaRepository,
    @Inject(AUTH_SETTINGS) private readonly settings: AuthSettings,
    private readonly sessionIssuer: SessionIssuer,
    private readonly context: RequestContext,
  ) {}

  async afterFirstFactor(
    user: UserDto,
    method: SignInMethod,
    trustedDeviceToken?: string,
  ): Promise<SignInResult> {
    const now = new Date();
    const factor = await this.mfa.findFactor(user.id);

    if (factor?.enabledAt) {
      const trusted =
        !!trustedDeviceToken &&
        (await this.mfa.isTrustedDevice(user.id, hashToken(trustedDeviceToken), now));
      if (!trusted) return this.challenge(user.id, 'verify', method, now);
    } else if (this.settings.mfa.requiredRoles.includes(user.role)) {
      return this.challenge(user.id, 'enroll', method, now);
    }
    return this.authenticate(user, method);
  }

  /** Starts the session (both factors done). Optionally trusts this device. */
  async authenticate(
    user: UserDto,
    method: SignInMethod,
    rememberDevice = false,
  ): Promise<SignInResult> {
    const tokens = await this.sessionIssuer.start(user, method);
    const days = this.settings.mfa.trustedDeviceDays;
    if (!rememberDevice || days === 0) return { status: 'authenticated', ...tokens, user };

    const { record, token } = newTrustedDevice({
      userId: user.id,
      days,
      userAgent: this.context.userAgent?.slice(0, 500) ?? null,
    });
    await this.mfa.createTrustedDevice(record);
    return { status: 'authenticated', ...tokens, user, trustedDeviceToken: token };
  }

  private async challenge(
    userId: string,
    purpose: 'verify' | 'enroll',
    method: SignInMethod,
    now: Date,
  ): Promise<SignInResult> {
    const ttlMinutes = this.settings.mfa.challengeTtlMinutes;
    const { record, token } = newMfaChallenge({ userId, purpose, method, ttlMinutes }, now);
    await this.mfa.createChallenge(record);
    return {
      status: purpose === 'verify' ? 'mfa_required' : 'mfa_setup_required',
      mfaToken: token,
      expiresIn: ttlMinutes * 60,
    };
  }
}
