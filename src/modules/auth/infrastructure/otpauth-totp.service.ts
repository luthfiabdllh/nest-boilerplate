import { Inject, Injectable } from '@nestjs/common';
import { Secret, TOTP } from 'otpauth';
import { AUTH_SETTINGS, type AuthSettings, type TotpService } from '../application/ports.js';

const PERIOD_SECONDS = 30;

/** RFC 6238 TOTP: SHA-1, 6 digits, 30 s — what every authenticator app supports. */
@Injectable()
export class OtpauthTotpService implements TotpService {
  constructor(@Inject(AUTH_SETTINGS) private readonly settings: AuthSettings) {}

  generateSecret(): string {
    return new Secret({ size: 20 }).base32;
  }

  keyUri(secret: string, accountName: string): string {
    return this.totp(secret, accountName).toString();
  }

  verify(secret: string, code: string, now: Date = new Date()): number | null {
    const token = code.replace(/\s/g, '');
    if (!/^\d{6}$/.test(token)) return null;
    const timestamp = now.getTime();
    // window 1: accept the previous/next step for clock drift.
    const delta = this.totp(secret).validate({ token, timestamp, window: 1 });
    return delta === null ? null : Math.floor(timestamp / 1000 / PERIOD_SECONDS) + delta;
  }

  private totp(secret: string, label = '') {
    return new TOTP({
      issuer: this.settings.mfa.issuer,
      label,
      algorithm: 'SHA1',
      digits: 6,
      period: PERIOD_SECONDS,
      secret: Secret.fromBase32(secret),
    });
  }
}
