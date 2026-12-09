import { createLocalJWKSet, exportJWK, type JWK, SignJWT } from 'jose';
import { generateKeyPairSync } from 'node:crypto';
import { Secret, TOTP } from 'otpauth';
import type { AuthSettings } from '../application/ports.js';
import { OAuthFailedError } from '../domain/auth.errors.js';
import { GoogleOAuthProvider } from './google-oauth.provider.js';
import { OtpauthTotpService } from './otpauth-totp.service.js';

describe('OtpauthTotpService', () => {
  const service = new OtpauthTotpService({ mfa: { issuer: 'Acme' } } as AuthSettings);
  const secret = service.generateSecret();
  const codeAt = (date: Date) =>
    new TOTP({ secret: Secret.fromBase32(secret) }).generate({ timestamp: date.getTime() });
  const now = new Date('2026-12-01T10:00:15Z');
  const step = Math.floor(now.getTime() / 30_000);

  it('builds an otpauth URI for authenticator apps', () => {
    expect(service.keyUri(secret, 'ann@example.com')).toMatch(
      /^otpauth:\/\/totp\/Acme:ann%40example\.com\?issuer=Acme&secret=[A-Z2-7]+/,
    );
  });

  it('returns the time step of a valid code, tolerating ±1 step of drift', () => {
    expect(service.verify(secret, codeAt(now), now)).toBe(step);
    expect(service.verify(secret, codeAt(new Date(now.getTime() - 30_000)), now)).toBe(step - 1);
    expect(service.verify(secret, ` ${codeAt(now)} `, now)).toBe(step);
    expect(service.verify(secret, codeAt(new Date(now.getTime() - 90_000)), now)).toBeNull();
    expect(service.verify(secret, '12345', now)).toBeNull();
  });
});

describe('GoogleOAuthProvider', () => {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  let jwks: { keys: JWK[] };

  beforeAll(async () => {
    jwks = { keys: [{ ...(await exportJWK(publicKey)), kid: 'g1', alg: 'RS256' }] };
  });

  const idToken = (claims: Record<string, unknown>, audience = 'client-1') =>
    new SignJWT({ email: 'Ann@Gmail.com', email_verified: true, name: 'Ann', ...claims })
      .setProtectedHeader({ alg: 'RS256', kid: 'g1' })
      .setIssuer('https://accounts.google.com')
      .setAudience(audience)
      .setSubject('google-sub-1')
      .setExpirationTime('5m')
      .sign(privateKey);

  const provider = (tokenResponse: () => Promise<Response>) => {
    const fetch = vi.fn((_url: string, _init: RequestInit) => tokenResponse());
    return {
      fetch,
      google: new GoogleOAuthProvider(
        { clientId: 'client-1', clientSecret: 'secret' },
        { fetch: fetch as unknown as typeof globalThis.fetch, keySet: createLocalJWKSet(jwks) },
      ),
    };
  };
  const input = {
    code: 'auth-code',
    codeVerifier: 'v'.repeat(43),
    redirectUri: 'http://localhost:3000/api/auth/oauth/google/callback',
  };

  it('exchanges the code with PKCE and returns the verified profile', async () => {
    const { google, fetch } = provider(async () => Response.json({ id_token: await idToken({}) }));
    await expect(google.exchange(input)).resolves.toEqual({
      subject: 'google-sub-1',
      email: 'ann@gmail.com',
      emailVerified: true,
      name: 'Ann',
    });
    const body = (fetch.mock.calls[0]?.[1]?.body as URLSearchParams).toString();
    expect(body).toContain('code_verifier=' + 'v'.repeat(43));
    expect(body).toContain('client_secret=secret');
  });

  it('rejects ID tokens for another client, a wrong nonce, or a failed exchange', async () => {
    const otherAudience = provider(async () =>
      Response.json({ id_token: await idToken({}, 'someone-else') }),
    );
    await expect(otherAudience.google.exchange(input)).rejects.toThrow(OAuthFailedError);

    const nonce = provider(async () => Response.json({ id_token: await idToken({ nonce: 'a' }) }));
    await expect(nonce.google.exchange({ ...input, nonce: 'b' })).rejects.toThrow(OAuthFailedError);

    const refused = provider(async () => new Response('invalid_grant', { status: 400 }));
    await expect(refused.google.exchange(input)).rejects.toThrow(OAuthFailedError);
  });

  it('is disabled without client credentials', () => {
    expect(new GoogleOAuthProvider({}).enabled).toBe(false);
  });
});
