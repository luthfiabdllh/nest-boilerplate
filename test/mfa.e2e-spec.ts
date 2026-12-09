import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { Secret, TOTP } from 'otpauth';
import { auth, createAccount, login, nextIp, PASSWORD, signIn } from './utils/accounts.js';
import { cleanDatabase } from './utils/database.js';
import { createTestApp } from './utils/test-app.js';

/**
 * An authenticator that never repeats a time step (the API rejects replays):
 * the previous, current and next step are all valid (±1 window), which gives
 * three usable codes per test.
 */
function authenticator(secret: string) {
  const totp = new TOTP({ secret: Secret.fromBase32(secret) });
  let offset = -1;
  return {
    next: () => {
      if (offset > 1) throw new Error('only 3 codes per test (±1 step window)');
      return totp.generate({ timestamp: Date.now() + 30_000 * offset++ });
    },
  };
}

describe('two-factor authentication (e2e)', () => {
  let app: NestFastifyApplication;

  const post = (url: string, payload: object = {}, headers: Record<string, string> = {}) =>
    app.inject({ method: 'POST', url, payload, headers, remoteAddress: nextIp() });

  /** Turns 2FA on for a signed-in user; returns the authenticator and recovery codes. */
  async function enable(accessToken: string) {
    const setup = await post('/v1/auth/mfa/setup', {}, auth(accessToken));
    expect(setup.statusCode).toBe(200);
    const { secret, otpauthUrl } = setup.json<{ data: { secret: string; otpauthUrl: string } }>()
      .data;
    expect(otpauthUrl).toContain('otpauth://totp/');
    const device = authenticator(secret);

    const enabled = await post('/v1/auth/mfa/enable', { code: device.next() }, auth(accessToken));
    expect(enabled.statusCode).toBe(200);
    const { recoveryCodes } = enabled.json<{ data: { recoveryCodes: string[] } }>().data;
    expect(recoveryCodes).toHaveLength(10);
    return { device, recoveryCodes };
  }

  beforeAll(async () => {
    app = await createTestApp({}, { realAuth: true });
  });

  beforeEach(() => cleanDatabase(app));

  afterAll(() => app.close());

  it('asks for a code after the password once 2FA is on', async () => {
    await createAccount(app, 'ann@example.com');
    const { device } = await enable((await login(app, 'ann@example.com')).accessToken);

    const first = await signIn(app, 'ann@example.com');
    expect(first).toMatchObject({ status: 'mfa_required' });
    expect(first.accessToken).toBeUndefined();

    const wrong = await post('/v1/auth/mfa/verify', { mfaToken: first.mfaToken, code: '000000' });
    expect(wrong.statusCode).toBe(422);
    expect(wrong.json().error).toMatchObject({
      code: 'AUTH_MFA_CODE_INVALID',
      details: { attemptsLeft: 4 },
    });

    const right = await post('/v1/auth/mfa/verify', {
      mfaToken: first.mfaToken,
      code: device.next(),
    });
    expect(right.statusCode).toBe(200);
    expect(right.json().data).toMatchObject({
      status: 'authenticated',
      user: { email: 'ann@example.com' },
    });

    // The mfaToken works once.
    const again = await post('/v1/auth/mfa/verify', {
      mfaToken: first.mfaToken,
      code: device.next(),
    });
    expect(again.json().error.code).toBe('AUTH_MFA_CHALLENGE_INVALID');
  });

  it('rejects a replayed code and abandons the sign-in after 5 wrong codes', async () => {
    await createAccount(app, 'ann@example.com');
    const { device } = await enable((await login(app, 'ann@example.com')).accessToken);
    const used = device.next();
    const firstLogin = await signIn(app, 'ann@example.com');
    await post('/v1/auth/mfa/verify', { mfaToken: firstLogin.mfaToken, code: used });

    const replay = await signIn(app, 'ann@example.com');
    const replayed = await post('/v1/auth/mfa/verify', { mfaToken: replay.mfaToken, code: used });
    expect(replayed.json().error.code).toBe('AUTH_MFA_CODE_INVALID');

    for (let i = 0; i < 3; i++) {
      await post('/v1/auth/mfa/verify', { mfaToken: replay.mfaToken, code: '111111' });
    }
    const fifth = await post('/v1/auth/mfa/verify', { mfaToken: replay.mfaToken, code: '111111' });
    expect(fifth.json().error.code).toBe('AUTH_MFA_CHALLENGE_INVALID');
    const afterwards = await post('/v1/auth/mfa/verify', {
      mfaToken: replay.mfaToken,
      code: device.next(),
    });
    expect(afterwards.statusCode).toBe(401);
  });

  it('accepts each recovery code once', async () => {
    await createAccount(app, 'ann@example.com');
    const { accessToken } = await login(app, 'ann@example.com');
    const { recoveryCodes } = await enable(accessToken);
    const code = recoveryCodes[0]!.toLowerCase(); // case doesn't matter

    const first = await signIn(app, 'ann@example.com');
    const ok = await post('/v1/auth/mfa/verify', { mfaToken: first.mfaToken, recoveryCode: code });
    expect(ok.json().data.status).toBe('authenticated');

    const status = await app.inject({
      method: 'GET',
      url: '/v1/auth/mfa',
      headers: auth(ok.json().data.accessToken),
    });
    expect(status.json().data).toMatchObject({ enabled: true, recoveryCodesRemaining: 9 });

    const second = await signIn(app, 'ann@example.com');
    const reused = await post('/v1/auth/mfa/verify', {
      mfaToken: second.mfaToken,
      recoveryCode: code,
    });
    expect(reused.statusCode).toBe(422);
  });

  it('remembers a device until the password changes', async () => {
    await createAccount(app, 'ann@example.com');
    const { device } = await enable((await login(app, 'ann@example.com')).accessToken);

    const challenge = await signIn(app, 'ann@example.com');
    const verified = await post('/v1/auth/mfa/verify', {
      mfaToken: challenge.mfaToken,
      code: device.next(),
      rememberDevice: true,
    });
    const { trustedDeviceToken, accessToken } = verified.json().data;
    expect(trustedDeviceToken).toEqual(expect.any(String));

    const remembered = await signIn(app, 'ann@example.com', PASSWORD, { trustedDeviceToken });
    expect(remembered.status).toBe('authenticated');

    await post(
      '/v1/auth/change-password',
      { currentPassword: PASSWORD, newPassword: 'brand-new-pass' },
      auth(accessToken),
    );
    const forgotten = await signIn(app, 'ann@example.com', 'brand-new-pass', {
      trustedDeviceToken,
    });
    expect(forgotten.status).toBe('mfa_required');
  });

  it('forces 2FA setup at sign-in for required roles, and keeps it on', async () => {
    await createAccount(app, 'mod@example.com', 'moderator');

    const first = await signIn(app, 'mod@example.com');
    expect(first.status).toBe('mfa_setup_required');

    const start = await post('/v1/auth/mfa/enroll/start', { mfaToken: first.mfaToken });
    const device = authenticator(start.json().data.secret);
    const confirm = await post('/v1/auth/mfa/enroll/confirm', {
      mfaToken: first.mfaToken,
      code: device.next(),
    });
    expect(confirm.statusCode).toBe(200);
    const { recoveryCodes, signIn: session } = confirm.json().data;
    expect(recoveryCodes).toHaveLength(10);
    expect(session).toMatchObject({ status: 'authenticated', user: { role: 'moderator' } });

    const disable = await post(
      '/v1/auth/mfa/disable',
      { password: PASSWORD, code: device.next() },
      auth(session.accessToken),
    );
    expect(disable.statusCode).toBe(403);
    expect(disable.json().error.code).toBe('AUTH_MFA_REQUIRED_BY_ROLE');

    expect((await signIn(app, 'mod@example.com')).status).toBe('mfa_required');
  });

  it('turns off with password and code', async () => {
    await createAccount(app, 'ann@example.com');
    const { accessToken } = await login(app, 'ann@example.com');
    const { device } = await enable(accessToken);

    const noPassword = await post('/v1/auth/mfa/disable', { code: '123456' }, auth(accessToken));
    expect(noPassword.json().error.code).toBe('AUTH_INVALID_CURRENT_PASSWORD');

    const ok = await post(
      '/v1/auth/mfa/disable',
      { password: PASSWORD, code: device.next() },
      auth(accessToken),
    );
    expect(ok.statusCode).toBe(200);
    expect((await signIn(app, 'ann@example.com')).status).toBe('authenticated');
  });

  it('lets an admin reset a user who lost their authenticator', async () => {
    const admin = await createAccount(app, 'admin@example.com', 'admin');
    const ann = await createAccount(app, 'ann@example.com');
    const annSession = await login(app, 'ann@example.com');
    await enable(annSession.accessToken);
    const adminSession = await login(app, 'admin@example.com');

    const self = await app.inject({
      method: 'DELETE',
      url: `/v1/users/${admin.id}/mfa`,
      headers: auth(adminSession.accessToken),
    });
    expect(self.statusCode).toBe(403);

    const reset = await app.inject({
      method: 'DELETE',
      url: `/v1/users/${ann.id}/mfa`,
      headers: auth(adminSession.accessToken),
    });
    expect(reset.statusCode).toBe(200);

    const me = await app.inject({
      method: 'GET',
      url: '/v1/auth/me',
      headers: auth(annSession.accessToken),
    });
    expect(me.statusCode).toBe(401); // signed out everywhere
    expect((await signIn(app, 'ann@example.com')).status).toBe('authenticated');
  });
});
