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
}

export const PASSWORD_HASHER = Symbol('PasswordHasher');
export const ACCESS_TOKEN_ISSUER = Symbol('AccessTokenIssuer');
export const AUTH_SETTINGS = Symbol('AuthSettings');
export const PUBLIC_KEY_SET = Symbol('PublicKeySet');

/** What a successful sign-in or refresh returns (same shape next-boilerplate expects). */
export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  /** Access token lifetime in seconds. */
  expiresIn: number;
}
