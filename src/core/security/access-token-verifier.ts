/**
 * Port between the global authentication guard (core) and the module that
 * issues tokens (`auth`). Core cannot import modules, so the auth module
 * provides this token and the guard resolves it at runtime.
 */
export interface VerifiedAccessToken {
  userId: string;
  role: string;
  email?: string;
  name?: string;
  /** Session (refresh-token family) the token belongs to. */
  sessionId?: string;
}

export interface AccessTokenVerifier {
  /**
   * Returns the token's claims when the signature, expiry, issuer/audience
   * AND the session are valid; null otherwise. Never throws for bad tokens.
   */
  verify(token: string): Promise<VerifiedAccessToken | null>;
}

export const ACCESS_TOKEN_VERIFIER = Symbol('AccessTokenVerifier');
