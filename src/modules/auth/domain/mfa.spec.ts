import { Credential } from './credential.entity.js';
import {
  generateRecoveryCodes,
  hashRecoveryCode,
  isChallengeUsable,
  MAX_MFA_ATTEMPTS,
  newMfaChallenge,
} from './mfa.js';

describe('recovery codes', () => {
  it('generates 10 unique, readable codes and stores only hashes', () => {
    const { codes, hashes } = generateRecoveryCodes();
    expect(codes).toHaveLength(10);
    expect(new Set(codes).size).toBe(10);
    for (const code of codes) expect(code).toMatch(/^[A-HJ-NP-Z2-9]{4}(-[A-HJ-NP-Z2-9]{4}){3}$/);
    expect(hashes[0]).toBe(hashRecoveryCode(codes[0]!));
    expect(hashes.join()).not.toContain(codes[0]!.slice(0, 4));
  });

  it('ignores case and dashes when typed', () => {
    expect(hashRecoveryCode('abcd-efgh-jkmn-pqrs')).toBe(hashRecoveryCode('ABCDEFGHJKMNPQRS'));
  });
});

describe('MFA challenges', () => {
  const now = new Date('2026-12-01T10:00:00Z');
  const { record } = newMfaChallenge(
    { userId: 'u-1', purpose: 'verify', method: 'password', ttlMinutes: 10 },
    now,
  );

  it('is usable for its purpose until expiry, use or too many attempts', () => {
    expect(isChallengeUsable(record, 'verify', now)).toBe(true);
    expect(isChallengeUsable(record, 'enroll', now)).toBe(false);
    expect(isChallengeUsable(record, 'verify', new Date(now.getTime() + 600_000))).toBe(false);
    expect(isChallengeUsable({ ...record, usedAt: now }, 'verify', now)).toBe(false);
    expect(isChallengeUsable({ ...record, attempts: MAX_MFA_ATTEMPTS }, 'verify', now)).toBe(false);
  });
});

describe('Credential claimed by a verified email owner', () => {
  it('drops a password set before the email was verified', () => {
    const squatted = Credential.create('u-1', { passwordHash: 'attacker', emailVerified: false });
    expect(squatted.claimByVerifiedEmailOwner()).toBe(true);
    expect(squatted.passwordHash).toBeNull();
    expect(squatted.isEmailVerified).toBe(true);
  });

  it('keeps the password of a verified account', () => {
    const owned = Credential.create('u-1', { passwordHash: 'owner', emailVerified: true });
    expect(owned.claimByVerifiedEmailOwner()).toBe(false);
    expect(owned.passwordHash).toBe('owner');
  });
});
