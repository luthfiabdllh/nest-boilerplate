import { AuthEvents } from '@shared/contracts/auth/auth.events.js';
import { hashToken } from '@shared/utils/secure-token.js';
import { InvalidOneTimeTokenError } from './auth.errors.js';
import { Credential } from './credential.entity.js';
import { assertUsable, issueOneTimeToken } from './one-time-token.js';
import { decideRefresh, newRefreshToken, type SessionRecord } from './session.js';

const t0 = new Date('2026-12-01T10:00:00Z');
const at = (seconds: number) => new Date(t0.getTime() + seconds * 1000);

describe('Credential lockout', () => {
  const policy = { maxAttempts: 3, lockoutMinutes: 15 };

  it('locks after N consecutive failures and reports the remaining time', () => {
    const credential = Credential.create('u-1', { passwordHash: 'h', emailVerified: true }, t0);
    credential.recordFailedLogin(policy, t0);
    credential.recordFailedLogin(policy, t0);
    expect(credential.isLocked(t0)).toBe(false);

    credential.recordFailedLogin(policy, t0);
    expect(credential.isLocked(at(60))).toBe(true);
    expect(credential.lockRemainingSeconds(at(60))).toBe(14 * 60);
    expect(credential.isLocked(at(15 * 60))).toBe(false);
    expect(credential.pullEvents().map((e) => e.type)).toEqual([AuthEvents.accountLocked]);
  });

  it('resets the counter on success and on a password change', () => {
    const credential = Credential.create('u-1', { passwordHash: 'h', emailVerified: true }, t0);
    credential.recordFailedLogin(policy, t0);
    credential.recordSuccessfulLogin();
    expect(credential.failedLoginCount).toBe(0);

    for (let i = 0; i < 3; i++) credential.recordFailedLogin(policy, t0);
    credential.setPassword('new-hash', 'reset', at(1));
    expect(credential.isLocked(at(2))).toBe(false);
  });

  it('records email verification once', () => {
    const credential = Credential.create('u-1', { passwordHash: null, emailVerified: false }, t0);
    credential.markEmailVerified(t0);
    credential.markEmailVerified(at(5));
    expect(credential.emailVerifiedAt).toEqual(t0);
    expect(credential.pullEvents().map((e) => e.type)).toEqual([AuthEvents.emailVerified]);
  });
});

describe('refresh token rotation', () => {
  const session: SessionRecord = {
    id: 's-1',
    userId: 'u-1',
    expiresAt: at(3600),
    lastUsedAt: t0,
    revokedAt: null,
    ip: null,
    userAgent: null,
    createdAt: t0,
  };
  const { record, token } = newRefreshToken(session.id, 3600, t0);

  it('stores only the hash of the token', () => {
    expect(record.tokenHash).toBe(hashToken(token));
  });

  it('rotates a fresh token', () => {
    expect(decideRefresh(record, session, 30, at(10))).toBe('rotate');
  });

  it('tolerates a replay within the grace period, then treats it as theft', () => {
    const spent = { ...record, usedAt: at(10) };
    expect(decideRefresh(spent, session, 30, at(40))).toBe('grace');
    expect(decideRefresh(spent, session, 30, at(41))).toBe('reuse');
  });

  it('refuses expired tokens and revoked or expired sessions', () => {
    expect(decideRefresh(record, session, 30, at(3600))).toBe('invalid');
    expect(decideRefresh(record, { ...session, revokedAt: t0 }, 30, at(1))).toBe('invalid');
    expect(decideRefresh(record, { ...session, expiresAt: at(5) }, 30, at(6))).toBe('invalid');
  });
});

describe('one-time tokens', () => {
  const user = { id: 'u-1', email: 'a@b.co', name: 'Ann' };

  it('carries the raw token only in the event', () => {
    const { record, event } = issueOneTimeToken(
      { user, purpose: 'password_reset', ttlMinutes: 60 },
      t0,
    );
    const payload = event.payload as { token: string; purpose: string };
    expect(event.type).toBe(AuthEvents.passwordResetRequested);
    expect(record.tokenHash).toBe(hashToken(payload.token));
    expect(payload.purpose).toBe('password_reset');
    expect(record.expiresAt).toEqual(at(3600));
  });

  it('is usable once, before expiry, for its purpose only', () => {
    const { record } = issueOneTimeToken(
      { user, purpose: 'email_verification', ttlMinutes: 1 },
      t0,
    );
    expect(() => assertUsable(record, ['email_verification'], at(30))).not.toThrow();
    expect(() => assertUsable(record, ['password_reset'], at(30))).toThrow(
      InvalidOneTimeTokenError,
    );
    expect(() => assertUsable(record, ['email_verification'], at(60))).toThrow(
      InvalidOneTimeTokenError,
    );
    expect(() => assertUsable({ ...record, usedAt: t0 }, ['email_verification'], at(1))).toThrow(
      InvalidOneTimeTokenError,
    );
    expect(() => assertUsable(null, ['email_verification'])).toThrow(InvalidOneTimeTokenError);
  });
});
