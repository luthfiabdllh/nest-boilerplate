import { Inject, Injectable } from '@nestjs/common';
import { decodeProtectedHeader, jwtVerify, SignJWT } from 'jose';
import { AppConfig } from '@core/config/app-config.js';
import type {
  AccessTokenVerifier,
  VerifiedAccessToken,
} from '@core/security/access-token-verifier.js';
import type { AccessTokenClaims, AccessTokenIssuer } from '../../application/ports.js';
import { SESSION_REPOSITORY, type SessionRepository } from '../../domain/auth.repositories.js';
import { isSessionActive } from '../../domain/session.js';
import { JWT_ALGORITHM, SigningKeys } from './signing-keys.js';

/**
 * Access tokens: short-lived RS256 JWTs. Claims match what next-boilerplate
 * reads (`userId`, `email`, `role`, `name`) plus `sid` (session id).
 *
 * Verification (the global guard, via ACCESS_TOKEN_VERIFIER) also checks the
 * session in the database, so a revoked session is rejected immediately
 * instead of when the token expires — one query per authenticated request.
 */
@Injectable()
export class JwtAccessTokens implements AccessTokenIssuer, AccessTokenVerifier {
  private readonly issuer: string;
  private readonly audience: string;
  private readonly ttlSeconds: number;

  constructor(
    private readonly keys: SigningKeys,
    @Inject(SESSION_REPOSITORY) private readonly sessions: SessionRepository,
    config: AppConfig,
  ) {
    this.issuer = config.get('JWT_ISSUER', { infer: true });
    this.audience = config.get('JWT_AUDIENCE', { infer: true });
    this.ttlSeconds = config.get('ACCESS_TOKEN_TTL', { infer: true });
  }

  async issue(claims: AccessTokenClaims): Promise<{ token: string; expiresIn: number }> {
    const { kid, key } = this.keys.signingKey;
    const token = await new SignJWT({
      userId: claims.userId,
      email: claims.email,
      role: claims.role,
      name: claims.name,
      sid: claims.sessionId,
    })
      .setProtectedHeader({ alg: JWT_ALGORITHM, kid, typ: 'JWT' })
      .setSubject(claims.userId)
      .setIssuer(this.issuer)
      .setAudience(this.audience)
      .setIssuedAt()
      .setExpirationTime(`${this.ttlSeconds}s`)
      .sign(key);
    return { token, expiresIn: this.ttlSeconds };
  }

  async verify(token: string): Promise<VerifiedAccessToken | null> {
    try {
      const key = this.keys.verificationKey(decodeProtectedHeader(token).kid);
      if (!key) return null;
      const { payload } = await jwtVerify(token, key, {
        algorithms: [JWT_ALGORITHM],
        issuer: this.issuer,
        audience: this.audience,
      });
      const { userId, role, email, name, sid } = payload;
      if (typeof userId !== 'string' || typeof role !== 'string' || typeof sid !== 'string') {
        return null;
      }

      const session = await this.sessions.findById(sid);
      if (!session || session.userId !== userId || !isSessionActive(session)) return null;

      return {
        userId,
        role,
        sessionId: sid,
        email: typeof email === 'string' ? email : undefined,
        name: typeof name === 'string' ? name : undefined,
      };
    } catch {
      return null; // malformed, expired, bad signature, wrong issuer/audience
    }
  }
}
