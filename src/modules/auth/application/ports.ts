/** Password hashing (argon2id adapter in infrastructure). */
export interface PasswordHasher {
  hash(password: string): Promise<string>;
  verify(hash: string, password: string): Promise<boolean>;
  /** True when the hash used weaker parameters than the current ones. */
  needsRehash(hash: string): boolean;
  /**
   * Burns the same time as a real verification. Called when there is no
   * account (or no password) so response times don't reveal which emails exist.
   */
  verifyDummy(password: string): Promise<void>;
}

export interface AccessTokenClaims {
  userId: string;
  email: string;
  role: string;
  name: string;
  sessionId: string;
}

/** Signs access tokens (JWT RS256 adapter in infrastructure). */
export interface AccessTokenIssuer {
  issue(claims: AccessTokenClaims): Promise<{ token: string; expiresIn: number }>;
}

/** Public keys that verify access tokens, as a JSON Web Key Set (RFC 7517). */
export interface PublicKeySet {
  readonly jwks: { keys: Record<string, unknown>[] };
}

/** TOTP (RFC 6238) — otpauth adapter in infrastructure. */
export interface TotpService {
  /** A new random secret, base32. */
  generateSecret(): string;
  /** `otpauth://` URI for authenticator apps (render it as a QR code). */
  keyUri(secret: string, accountName: string): string;
  /** The time step of a valid code (±1 step of clock drift), or null. */
  verify(secret: string, code: string, now?: Date): number | null;
}

export interface OAuthProfile {
  /** Stable id of the user at the provider (`sub`). */
  subject: string;
  email: string;
  emailVerified: boolean;
  name: string | null;
}

/** An external identity provider (Google adapter in infrastructure). */
export interface OAuthProvider {
  readonly name: string;
  readonly enabled: boolean;
  /** Public client id the frontend needs to build the authorize URL. */
  readonly clientId: string;
  /** Exchanges an authorization code (PKCE) for the verified user profile. */
  exchange(input: {
    code: string;
    codeVerifier: string;
    redirectUri: string;
    nonce?: string;
  }): Promise<OAuthProfile>;
}

export type RegistrationMode = 'open' | 'invite' | 'closed';

/** Module settings, provided from configuration in `auth.module.ts`. */
export interface AuthSettings {
  refreshTokenTtlSeconds: number;
  refreshReuseGraceSeconds: number;
  registrationMode: RegistrationMode;
  emailVerificationRequired: boolean;
  lockout: { maxAttempts: number; lockoutMinutes: number };
  passwordResetTtlMinutes: number;
  emailVerificationTtlMinutes: number;
  mfa: {
    issuer: string;
    requiredRoles: readonly string[];
    trustedDeviceDays: number;
    challengeTtlMinutes: number;
  };
  oauthRedirectUris: readonly string[];
}

/**
 * Erases everything `auth` stores about a user (credential, sessions and
 * refresh tokens, emailed tokens, 2FA, trusted devices, linked accounts)
 * once the user is purged. Idempotent.
 */
export interface UserAuthDataEraser {
  eraseUser(userId: string): Promise<void>;
}

export const PASSWORD_HASHER = Symbol('PasswordHasher');
export const USER_AUTH_DATA_ERASER = Symbol('UserAuthDataEraser');
export const ACCESS_TOKEN_ISSUER = Symbol('AccessTokenIssuer');
export const AUTH_SETTINGS = Symbol('AuthSettings');
export const PUBLIC_KEY_SET = Symbol('PublicKeySet');
export const TOTP_SERVICE = Symbol('TotpService');
export const OAUTH_PROVIDERS = Symbol('OAuthProviders');

/** What a successful sign-in or refresh returns (same shape next-boilerplate expects). */
export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  /** Access token lifetime in seconds. */
  expiresIn: number;
}
