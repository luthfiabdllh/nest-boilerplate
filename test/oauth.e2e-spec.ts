import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { OAuthProfile, OAuthProvider } from '../src/modules/auth/application/ports.js';
import { OAuthFailedError } from '../src/modules/auth/domain/auth.errors.js';
import { GoogleOAuthProvider } from '../src/modules/auth/infrastructure/google-oauth.provider.js';
import { auth, createAccount, login, nextIp, PASSWORD } from './utils/accounts.js';
import { cleanDatabase } from './utils/database.js';
import { createTestApp } from './utils/test-app.js';

/**
 * Stands in for Google: the "authorization code" is the JSON profile the
 * provider would return. The real adapter is unit-tested against a fake
 * token endpoint and JWKS.
 */
const fakeGoogle: OAuthProvider = {
  name: 'google',
  enabled: true,
  clientId: 'test-client-id',
  exchange: async ({ code }) => {
    if (code === 'bad') throw new OAuthFailedError();
    return JSON.parse(code) as OAuthProfile;
  },
};

const REDIRECT = 'http://localhost:3000/api/auth/oauth/google/callback';

describe('sign-in with Google (e2e)', () => {
  let app: NestFastifyApplication;

  const google = (profile: Partial<OAuthProfile> | 'bad', redirectUri = REDIRECT) =>
    app.inject({
      method: 'POST',
      url: '/v1/auth/oauth/google',
      remoteAddress: nextIp(),
      payload: {
        code:
          profile === 'bad'
            ? 'bad'
            : JSON.stringify({
                subject: 'google-1',
                email: 'ann@gmail.com',
                emailVerified: true,
                name: 'Ann Google',
                ...profile,
              }),
        codeVerifier: 'v'.repeat(43),
        redirectUri,
      },
    });

  beforeAll(async () => {
    app = await createTestApp(
      {},
      { realAuth: true, overrides: [{ provide: GoogleOAuthProvider, useValue: fakeGoogle }] },
    );
  });

  beforeEach(() => cleanDatabase(app));

  afterAll(() => app.close());

  it('lists the enabled providers with their public client id', async () => {
    const res = await app.inject({ method: 'GET', url: '/v1/auth/oauth/providers' });
    expect(res.json().data).toEqual({
      providers: [{ name: 'google', clientId: 'test-client-id' }],
    });
  });

  it('signs up a new user (REGISTRATION_MODE=open) and signs them in again', async () => {
    const first = await google({});
    expect(first.statusCode).toBe(200);
    expect(first.json().data).toMatchObject({
      status: 'authenticated',
      user: { email: 'ann@gmail.com', name: 'Ann Google', role: 'user' },
    });

    const again = await google({ email: 'changed@gmail.com' }); // same Google account
    expect(again.json().data.user.id).toBe(first.json().data.user.id);

    const accounts = await app.inject({
      method: 'GET',
      url: '/v1/auth/oauth/accounts',
      headers: auth(again.json().data.accessToken),
    });
    expect(accounts.json().data).toEqual([
      expect.objectContaining({ provider: 'google', email: 'ann@gmail.com' }),
    ]);
  });

  it('links to an existing account with the same verified email', async () => {
    const ann = await createAccount(app, 'ann@gmail.com');
    const res = await google({});
    expect(res.json().data.user.id).toBe(ann.id);
    await expect(login(app, 'ann@gmail.com')).resolves.toBeDefined(); // password still works
  });

  it('takes over an unverified look-alike account and drops its password', async () => {
    // Someone registered with this email but never verified it.
    await app.inject({
      method: 'POST',
      url: '/v1/auth/register',
      remoteAddress: nextIp(),
      payload: { name: 'Squatter', email: 'ann@gmail.com', password: PASSWORD },
    });

    const owner = await google({});
    expect(owner.json().data.status).toBe('authenticated');

    const squatter = await app.inject({
      method: 'POST',
      url: '/v1/auth/login',
      remoteAddress: nextIp(),
      payload: { email: 'ann@gmail.com', password: PASSWORD },
    });
    expect(squatter.statusCode).toBe(401);
  });

  it('refuses unverified emails, unknown redirects and failed exchanges', async () => {
    expect((await google({ emailVerified: false })).json().error.code).toBe(
      'AUTH_OAUTH_EMAIL_NOT_VERIFIED',
    );
    expect((await google({}, 'https://evil.example/cb')).json().error.code).toBe(
      'AUTH_OAUTH_REDIRECT_NOT_ALLOWED',
    );
    expect((await google('bad')).json().error.code).toBe('AUTH_OAUTH_FAILED');
  });

  it('still requires 2FA (moderators must set it up)', async () => {
    await createAccount(app, 'mod@gmail.com', 'moderator');
    const res = await google({ email: 'mod@gmail.com', subject: 'google-mod' });
    expect(res.json().data.status).toBe('mfa_setup_required');
  });

  it('does not unlink the last way to sign in', async () => {
    const signedUp = (await google({})).json().data;
    const [account] = (
      await app.inject({
        method: 'GET',
        url: '/v1/auth/oauth/accounts',
        headers: auth(signedUp.accessToken),
      })
    ).json().data;

    const unlink = await app.inject({
      method: 'DELETE',
      url: `/v1/auth/oauth/accounts/${account.id}`,
      headers: auth(signedUp.accessToken),
    });
    expect(unlink.statusCode).toBe(409);
    expect(unlink.json().error.code).toBe('AUTH_OAUTH_LAST_SIGN_IN_METHOD');
  });
});
