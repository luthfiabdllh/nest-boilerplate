import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { createLocalJWKSet, type JSONWebKeySet, jwtVerify } from 'jose';
import { auth, createAccount, login, nextIp, PASSWORD, type Tokens } from './utils/accounts.js';
import { cleanDatabase } from './utils/database.js';
import { flushOutbox, mailbox } from './utils/outbox.js';
import { createTestApp } from './utils/test-app.js';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe('auth API (e2e, real tokens)', () => {
  let app: NestFastifyApplication;

  const post = (url: string, payload?: object, headers: Record<string, string> = {}) =>
    app.inject({ method: 'POST', url, payload, headers, remoteAddress: nextIp() });
  const me = (token: string) =>
    app.inject({ method: 'GET', url: '/v1/auth/me', headers: auth(token) });
  const tokenFromMail = (to: string, path: string) => {
    const link = mailbox(app).assertSent({ to }).link(new RegExp(path));
    return new URL(link).searchParams.get('token')!;
  };

  beforeAll(async () => {
    app = await createTestApp({}, { realAuth: true });
  });

  beforeEach(async () => {
    await cleanDatabase(app);
    mailbox(app).clear();
  });

  afterAll(() => app.close());

  describe('sign-up and email verification', () => {
    it('registers, requires verification, then signs in', async () => {
      const register = await post('/v1/auth/register', {
        name: 'Ann Example',
        email: 'Ann@Example.com',
        password: PASSWORD,
      });
      expect(register.statusCode).toBe(201);
      expect(register.json().data).toMatchObject({ email: 'ann@example.com', role: 'user' });

      const early = await post('/v1/auth/login', { email: 'ann@example.com', password: PASSWORD });
      expect(early.statusCode).toBe(403);
      expect(early.json().error.code).toBe('AUTH_EMAIL_NOT_VERIFIED');

      await flushOutbox(app);
      const token = tokenFromMail('ann@example.com', '/verify-email');
      expect((await post('/v1/auth/verify-email', { token })).statusCode).toBe(200);
      expect((await post('/v1/auth/verify-email', { token })).json().error.code).toBe(
        'AUTH_TOKEN_INVALID',
      );

      const res = await post('/v1/auth/login', { email: 'ann@example.com', password: PASSWORD });
      expect(res.statusCode).toBe(200);
      expect(res.json().data).toMatchObject({
        expiresIn: 900,
        user: { email: 'ann@example.com' },
      });
    });

    it('rejects duplicate emails and weak passwords', async () => {
      await createAccount(app, 'ann@example.com');
      const dup = await post('/v1/auth/register', {
        name: 'Ann',
        email: 'ann@example.com',
        password: PASSWORD,
      });
      expect(dup.statusCode).toBe(409);
      const weak = await post('/v1/auth/register', {
        name: 'Bob',
        email: 'bob@example.com',
        password: 'short',
      });
      expect(weak.statusCode).toBe(422);
    });
  });

  describe('sign-in', () => {
    it('issues RS256 tokens verifiable with the public JWKS (as next-boilerplate does)', async () => {
      const user = await createAccount(app, 'ann@example.com', 'moderator');
      const { accessToken } = await login(app, 'ann@example.com');

      const jwks = (
        await app.inject({ method: 'GET', url: '/.well-known/jwks.json' })
      ).json<JSONWebKeySet>();
      const { payload } = await jwtVerify(accessToken, createLocalJWKSet(jwks), {
        issuer: 'http://localhost:4000',
        audience: 'web',
      });
      expect(payload).toMatchObject({
        userId: user.id,
        email: 'ann@example.com',
        role: 'moderator',
      });

      expect((await me(accessToken)).json().data).toMatchObject({ id: user.id });
    });

    it('answers the same way for unknown emails and wrong passwords', async () => {
      await createAccount(app, 'ann@example.com');
      const unknown = await post('/v1/auth/login', {
        email: 'nobody@example.com',
        password: PASSWORD,
      });
      const wrong = await post('/v1/auth/login', {
        email: 'ann@example.com',
        password: 'wrong-password',
      });
      expect(unknown.statusCode).toBe(401);
      expect(wrong.statusCode).toBe(401);
      expect(unknown.json().error.message).toBe(wrong.json().error.message);
    });

    it('locks the account after 5 wrong passwords, even for the right one', async () => {
      await createAccount(app, 'ann@example.com');
      for (let i = 0; i < 4; i++) {
        const res = await post('/v1/auth/login', {
          email: 'ann@example.com',
          password: 'nope-nope',
        });
        expect(res.statusCode).toBe(401);
      }
      const fifth = await post('/v1/auth/login', {
        email: 'ann@example.com',
        password: 'nope-nope',
      });
      expect(fifth.statusCode).toBe(423);
      expect(fifth.json().error.details.retryAfterSeconds).toBeGreaterThan(800);

      const right = await post('/v1/auth/login', { email: 'ann@example.com', password: PASSWORD });
      expect(right.statusCode).toBe(423);
    });

    it('refuses deactivated users', async () => {
      const admin = await createAccount(app, 'admin@example.com', 'admin');
      const ann = await createAccount(app, 'ann@example.com');
      const adminTokens = await login(app, 'admin@example.com');
      const annTokens = await login(app, 'ann@example.com');

      const res = await app.inject({
        method: 'PATCH',
        url: `/v1/users/${ann.id}`,
        headers: auth(adminTokens.accessToken),
        payload: { status: 'inactive', version: ann.version },
      });
      expect(res.statusCode).toBe(200);
      expect(admin.role).toBe('admin');

      // Signed out immediately — no waiting for the access token to expire.
      expect((await me(annTokens.accessToken)).statusCode).toBe(401);
      expect(
        (await post('/v1/auth/refresh', undefined, auth(annTokens.refreshToken))).statusCode,
      ).toBe(401);
      const again = await post('/v1/auth/login', { email: 'ann@example.com', password: PASSWORD });
      expect(again.json().error.code).toBe('AUTH_USER_INACTIVE');
    });
  });

  describe('refresh token rotation', () => {
    let tokens: Tokens;
    const refresh = (token: string) => post('/v1/auth/refresh', undefined, auth(token));

    beforeEach(async () => {
      await createAccount(app, 'ann@example.com');
      tokens = await login(app, 'ann@example.com');
    });

    it('rotates the pair on every refresh', async () => {
      const res = await refresh(tokens.refreshToken);
      expect(res.statusCode).toBe(200);
      const next = res.json<{ data: Tokens }>().data;
      expect(next.refreshToken).not.toBe(tokens.refreshToken);
      expect((await me(next.accessToken)).statusCode).toBe(200);
      expect((await refresh(next.refreshToken)).statusCode).toBe(200);
    });

    it('tolerates a parallel replay, then revokes the session on a late replay', async () => {
      expect((await refresh(tokens.refreshToken)).statusCode).toBe(200);
      // Within REFRESH_REUSE_GRACE_SECONDS (1s in tests): another tab refreshing.
      expect((await refresh(tokens.refreshToken)).statusCode).toBe(200);

      await sleep(1100);
      const reused = await refresh(tokens.refreshToken);
      expect(reused.statusCode).toBe(401);
      expect(reused.json().error.code).toBe('AUTH_REFRESH_REUSED');
      expect((await me(tokens.accessToken)).statusCode).toBe(401);
    });

    it('rejects unknown tokens and a missing header', async () => {
      expect((await refresh('not-a-real-token')).json().error.code).toBe('AUTH_REFRESH_INVALID');
      expect((await post('/v1/auth/refresh')).statusCode).toBe(401);
    });

    it('logout ends the session', async () => {
      const res = await post('/v1/auth/logout', undefined, auth(tokens.accessToken));
      expect(res.json()).toEqual({ success: true, data: null });
      expect((await me(tokens.accessToken)).statusCode).toBe(401);
      expect((await refresh(tokens.refreshToken)).statusCode).toBe(401);
    });
  });

  describe('passwords', () => {
    it('change-password keeps this session and signs out the others', async () => {
      await createAccount(app, 'ann@example.com');
      const laptop = await login(app, 'ann@example.com');
      const phone = await login(app, 'ann@example.com');

      const wrong = await post(
        '/v1/auth/change-password',
        { currentPassword: 'wrong-one', newPassword: 'new-password-123' },
        auth(laptop.accessToken),
      );
      expect(wrong.statusCode).toBe(422);
      expect(wrong.json().error.code).toBe('AUTH_INVALID_CURRENT_PASSWORD');

      const ok = await post(
        '/v1/auth/change-password',
        { currentPassword: PASSWORD, newPassword: 'new-password-123' },
        auth(laptop.accessToken),
      );
      expect(ok.statusCode).toBe(200);
      expect((await me(laptop.accessToken)).statusCode).toBe(200);
      expect((await me(phone.accessToken)).statusCode).toBe(401);
      await expect(login(app, 'ann@example.com', 'new-password-123')).resolves.toBeDefined();
    });

    it('forgot → email → reset signs out every session; the link works once', async () => {
      await createAccount(app, 'ann@example.com');
      const session = await login(app, 'ann@example.com');

      expect(
        (await post('/v1/auth/forgot-password', { email: 'nobody@example.com' })).statusCode,
      ).toBe(200);
      expect(
        (await post('/v1/auth/forgot-password', { email: 'ann@example.com' })).statusCode,
      ).toBe(200);
      await flushOutbox(app);
      expect(mailbox(app).filter()).toHaveLength(1);
      const token = tokenFromMail('ann@example.com', '/reset-password');

      const reset = await post('/v1/auth/reset-password', { token, password: 'brand-new-pass' });
      expect(reset.statusCode).toBe(200);
      expect((await me(session.accessToken)).statusCode).toBe(401);
      await expect(login(app, 'ann@example.com', 'brand-new-pass')).resolves.toBeDefined();

      const again = await post('/v1/auth/reset-password', { token, password: 'another-pass-1' });
      expect(again.json().error.code).toBe('AUTH_TOKEN_INVALID');
    });

    it('users created by an admin receive a link to set their password', async () => {
      await createAccount(app, 'admin@example.com', 'admin');
      const admin = await login(app, 'admin@example.com');
      const created = await app.inject({
        method: 'POST',
        url: '/v1/users',
        headers: auth(admin.accessToken),
        payload: { email: 'new@example.com', name: 'New Person' },
      });
      expect(created.statusCode).toBe(201);

      await flushOutbox(app);
      const mail = mailbox(app).assertSent({ to: 'new@example.com' });
      expect(mail.subject).toContain('account is ready');
      const link = new URL(mail.link(/reset-password/));
      expect(link.searchParams.get('setup')).toBe('1');

      await post('/v1/auth/reset-password', {
        token: link.searchParams.get('token'),
        password: 'chosen-by-me-1',
      });
      await expect(login(app, 'new@example.com', 'chosen-by-me-1')).resolves.toBeDefined();
    });
  });

  describe('invitations and profile', () => {
    it('accepting an invitation creates a verified account', async () => {
      await createAccount(app, 'admin@example.com', 'admin');
      const admin = await login(app, 'admin@example.com');
      await app.inject({
        method: 'POST',
        url: '/v1/users/invitations',
        headers: auth(admin.accessToken),
        payload: { email: 'guest@example.com', role: 'moderator' },
      });
      await flushOutbox(app);
      const token = tokenFromMail('guest@example.com', '/accept-invite');

      const accepted = await post('/v1/auth/invitations/accept', {
        token,
        name: 'Guest',
        password: PASSWORD,
      });
      expect(accepted.statusCode).toBe(201);
      expect(accepted.json().data).toMatchObject({ email: 'guest@example.com', role: 'moderator' });
      await expect(login(app, 'guest@example.com')).resolves.toBeDefined();
    });

    it('PATCH /auth/me needs the current version', async () => {
      const ann = await createAccount(app, 'ann@example.com');
      const { accessToken } = await login(app, 'ann@example.com');
      const patch = (payload: object) =>
        app.inject({ method: 'PATCH', url: '/v1/auth/me', headers: auth(accessToken), payload });

      expect((await patch({ name: 'Ann B' })).statusCode).toBe(428);
      const ok = await patch({ name: 'Ann B', version: ann.version });
      expect(ok.json().data).toMatchObject({ name: 'Ann B', version: ann.version + 1 });
      expect((await patch({ name: 'Ann C', version: ann.version })).statusCode).toBe(409);
    });
  });

  it('records sign-in activity in the audit trail without secrets', async () => {
    await createAccount(app, 'admin@example.com', 'admin');
    for (let i = 0; i < 5; i++) {
      await post('/v1/auth/login', { email: 'admin@example.com', password: 'wrong-password' });
    }
    // Locked now; a password reset is the way back in (it lifts the lock).
    await post('/v1/auth/forgot-password', { email: 'admin@example.com' });
    await flushOutbox(app);
    await post('/v1/auth/reset-password', {
      token: tokenFromMail('admin@example.com', '/reset-password'),
      password: PASSWORD,
    });
    const { accessToken } = await login(app, 'admin@example.com');
    await flushOutbox(app);

    const res = await app.inject({
      method: 'GET',
      url: '/v1/audit-logs?limit=50',
      headers: auth(accessToken),
    });
    const actions = res.json<{ data: { action: string }[] }>().data.map((e) => e.action);
    expect(actions).toEqual(
      expect.arrayContaining([
        'auth.login-failed',
        'auth.account-locked',
        'auth.password-reset-requested',
        'auth.password-changed',
        'auth.login-succeeded',
      ]),
    );
    expect(res.body).not.toContain('wrong-password');
  });
});
