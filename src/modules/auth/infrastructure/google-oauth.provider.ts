import { createRemoteJWKSet, type JWTVerifyGetKey, jwtVerify } from 'jose';
import type { OAuthProfile, OAuthProvider } from '../application/ports.js';
import { OAuthFailedError } from '../domain/auth.errors.js';

const TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';
const JWKS_URI = 'https://www.googleapis.com/oauth2/v3/certs';
const ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];
const TIMEOUT_MS = 8000;

export interface GoogleOAuthSettings {
  clientId?: string;
  clientSecret?: string;
}

/** Network seams, replaced in tests. */
export interface GoogleOAuthDeps {
  fetch: typeof fetch;
  keySet: JWTVerifyGetKey;
}

/**
 * Google sign-in (OpenID Connect, authorization code + PKCE). The browser
 * flow (state, PKCE verifier, nonce) runs in the frontend; this exchanges
 * the code server-side with the client secret and verifies the ID token
 * (signature against Google's keys, issuer, audience, expiry, nonce).
 */
export class GoogleOAuthProvider implements OAuthProvider {
  readonly name = 'google';
  private readonly deps: GoogleOAuthDeps;

  constructor(
    private readonly settings: GoogleOAuthSettings,
    deps?: Partial<GoogleOAuthDeps>,
  ) {
    this.deps = {
      fetch: deps?.fetch ?? globalThis.fetch.bind(globalThis),
      keySet: deps?.keySet ?? createRemoteJWKSet(new URL(JWKS_URI)),
    };
  }

  get clientId(): string {
    return this.settings.clientId ?? '';
  }

  get enabled(): boolean {
    return !!this.settings.clientId && !!this.settings.clientSecret;
  }

  async exchange(input: {
    code: string;
    codeVerifier: string;
    redirectUri: string;
    nonce?: string;
  }): Promise<OAuthProfile> {
    const response = await this.deps.fetch(TOKEN_ENDPOINT, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code: input.code,
        code_verifier: input.codeVerifier,
        redirect_uri: input.redirectUri,
        client_id: this.settings.clientId ?? '',
        client_secret: this.settings.clientSecret ?? '',
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) throw new OAuthFailedError();

    const { id_token: idToken } = (await response.json()) as { id_token?: string };
    if (!idToken) throw new OAuthFailedError();

    const { payload } = await jwtVerify(idToken, this.deps.keySet, {
      issuer: ISSUERS,
      audience: this.settings.clientId,
    }).catch(() => {
      throw new OAuthFailedError();
    });
    if (input.nonce && payload.nonce !== input.nonce) throw new OAuthFailedError();
    if (typeof payload.sub !== 'string' || typeof payload.email !== 'string') {
      throw new OAuthFailedError();
    }

    return {
      subject: payload.sub,
      email: payload.email.toLowerCase(),
      emailVerified: payload.email_verified === true,
      name: typeof payload.name === 'string' ? payload.name : null,
    };
  }
}
