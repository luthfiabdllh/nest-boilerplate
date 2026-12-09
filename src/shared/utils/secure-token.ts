import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

/**
 * Opaque, URL-safe secret for links and tokens (invitations, password reset,
 * refresh tokens): 256 bits of randomness.
 */
export function generateSecureToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

/**
 * Tokens are stored only as their SHA-256 hash: a database leak does not
 * leak usable tokens. High-entropy tokens don't need a slow hash.
 */
export function hashToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

export function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}
