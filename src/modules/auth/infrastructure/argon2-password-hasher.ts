import { Injectable } from '@nestjs/common';
import * as argon2 from 'argon2';
import type { PasswordHasher } from '../application/ports.js';

/**
 * argon2id with the library defaults (m=64 MiB, t=3, p=4) — above the OWASP
 * minimum. Raising them later is safe: `needsRehash` upgrades hashes at the
 * next successful sign-in.
 */
const OPTIONS = { type: argon2.argon2id } as const;

@Injectable()
export class Argon2PasswordHasher implements PasswordHasher {
  private dummyHash?: Promise<string>;

  hash(password: string): Promise<string> {
    return argon2.hash(password, OPTIONS);
  }

  async verify(hash: string, password: string): Promise<boolean> {
    try {
      return await argon2.verify(hash, password);
    } catch {
      return false; // malformed hash
    }
  }

  needsRehash(hash: string): boolean {
    return argon2.needsRehash(hash);
  }

  async verifyDummy(password: string): Promise<void> {
    this.dummyHash ??= argon2.hash('timing-equalizer-not-a-real-password', OPTIONS);
    await this.verify(await this.dummyHash, password);
  }
}
