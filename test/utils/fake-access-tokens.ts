import { Injectable } from '@nestjs/common';
import type {
  AccessTokenVerifier,
  VerifiedAccessToken,
} from '../../src/core/security/access-token-verifier.js';
import type { Role } from '../../src/shared/rbac/rbac.js';

/**
 * Stand-in for the auth module's verifier: accepts `test.<role>.<userId>`.
 * Lets modules be tested end-to-end through the real guards without
 * signing JWTs. The auth module's own e2e tests use real tokens.
 */
@Injectable()
export class FakeAccessTokenVerifier implements AccessTokenVerifier {
  async verify(token: string): Promise<VerifiedAccessToken | null> {
    const [prefix, role, userId] = token.split('.');
    return prefix === 'test' && role && userId ? { userId, role } : null;
  }
}

export function bearer(role: Role, userId: string): { authorization: string } {
  return { authorization: `Bearer test.${role}.${userId}` };
}
