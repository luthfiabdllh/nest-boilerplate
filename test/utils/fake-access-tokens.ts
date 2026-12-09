import { Injectable } from '@nestjs/common';
import {
  ACCESS_TOKEN_VERIFIER,
  type AccessTokenVerifier,
  type VerifiedAccessToken,
} from '../../src/core/security/access-token-verifier.js';
import type { Role } from '../../src/shared/rbac/rbac.js';

/**
 * Stand-in for the auth module's verifier: accepts `test.<role>.<userId>`.
 * Lets modules be tested end-to-end through the real guards without
 * signing JWTs. The auth module's own e2e tests use real tokens.
 */
@Injectable()
class FakeAccessTokenVerifier implements AccessTokenVerifier {
  async verify(token: string): Promise<VerifiedAccessToken | null> {
    const [prefix, role, userId] = token.split('.');
    return prefix === 'test' && role && userId ? { userId, role } : null;
  }
}

export const fakeAccessTokenVerifier = {
  provide: ACCESS_TOKEN_VERIFIER,
  useClass: FakeAccessTokenVerifier,
};

export function bearer(role: Role, userId: string): { authorization: string } {
  return { authorization: `Bearer test.${role}.${userId}` };
}
