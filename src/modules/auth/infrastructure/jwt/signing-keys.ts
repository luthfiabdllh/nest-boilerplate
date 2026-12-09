import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { type JWK, exportJWK } from 'jose';
import {
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  type KeyObject,
} from 'node:crypto';
import * as z from 'zod';
import { AppConfig } from '@core/config/app-config.js';
import type { PublicKeySet } from '../../application/ports.js';

export const JWT_ALGORITHM = 'RS256';

interface VerificationKey {
  kid: string;
  key: KeyObject;
  jwk: JWK;
}

const previousKeysSchema = z.array(
  z.object({ kid: z.string().min(1), publicKey: z.string().min(1) }),
);

const fromBase64Pem = (value: string) => Buffer.from(value, 'base64').toString('utf8');

/**
 * The RS256 key pair that signs access tokens, plus the public keys of
 * previous pairs that are still accepted during a rotation.
 *
 * Rotation (README → "Rotasi kunci JWT"):
 * 1. Generate a new pair (`npm run keys:generate`).
 * 2. Move the current public key + kid to JWT_PREVIOUS_PUBLIC_KEYS, set the
 *    new JWT_PRIVATE_KEY / JWT_KID, deploy.
 * 3. After ACCESS_TOKEN_TTL, remove the old entry.
 */
@Injectable()
export class SigningKeys implements OnModuleInit, PublicKeySet {
  private readonly logger = new Logger(SigningKeys.name);
  private signing!: { kid: string; key: KeyObject };
  private readonly verification = new Map<string, VerificationKey>();

  constructor(private readonly config: AppConfig) {}

  async onModuleInit(): Promise<void> {
    const kid = this.config.get('JWT_KID', { infer: true });
    const configured = this.config.get('JWT_PRIVATE_KEY', { infer: true });

    let privateKey: KeyObject;
    if (configured) {
      privateKey = createPrivateKey(fromBase64Pem(configured));
    } else {
      // parseEnv() refuses a missing key in production.
      this.logger.warn(
        'JWT_PRIVATE_KEY is not set: using a throwaway key. Tokens stop working after a restart.',
      );
      ({ privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 }));
    }
    this.signing = { kid, key: privateKey };
    await this.addVerificationKey(kid, createPublicKey(privateKey));

    const previous = this.config.get('JWT_PREVIOUS_PUBLIC_KEYS', { infer: true });
    if (previous) {
      for (const entry of previousKeysSchema.parse(JSON.parse(previous))) {
        await this.addVerificationKey(entry.kid, createPublicKey(fromBase64Pem(entry.publicKey)));
      }
    }
  }

  get signingKey(): { kid: string; key: KeyObject } {
    return this.signing;
  }

  verificationKey(kid: string | undefined): KeyObject | undefined {
    return kid ? this.verification.get(kid)?.key : undefined;
  }

  /** Public keys as a JWK Set (`/.well-known/jwks.json`). */
  get jwks(): { keys: JWK[] } {
    return { keys: [...this.verification.values()].map((entry) => entry.jwk) };
  }

  private async addVerificationKey(kid: string, key: KeyObject): Promise<void> {
    const jwk = { ...(await exportJWK(key)), kid, alg: JWT_ALGORITHM, use: 'sig' };
    this.verification.set(kid, { kid, key, jwk });
  }
}
