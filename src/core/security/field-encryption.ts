import { Injectable, Logger } from '@nestjs/common';
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { AppConfig } from '../config/app-config.js';

const ALGORITHM = 'aes-256-gcm';
const IV_BYTES = 12;
const FORMAT_VERSION = 'v1';

/** Never used outside development/test; production requires ENCRYPTION_KEY. */
const DEVELOPMENT_KEY = createHash('sha256').update('insecure-development-key').digest();

interface Key {
  id: string;
  bytes: Buffer;
}

/**
 * Encrypts small secrets stored in the database (2FA secrets) with
 * AES-256-GCM. Ciphertext format: `v1.<keyId>.<iv>.<tag>.<data>` (base64url),
 * where keyId identifies the key — so ENCRYPTION_PREVIOUS_KEYS can still
 * decrypt values written before a rotation, while new values use the
 * current key.
 */
@Injectable()
export class FieldEncryption {
  private readonly current: Key;
  private readonly keys = new Map<string, Key>();

  constructor(config: AppConfig) {
    const configured = config.get('ENCRYPTION_KEY', { infer: true });
    if (!configured) {
      new Logger(FieldEncryption.name).warn(
        'ENCRYPTION_KEY is not set: using an insecure development key.',
      );
    }
    this.current = toKey(configured ? decodeKey(configured) : DEVELOPMENT_KEY);
    this.keys.set(this.current.id, this.current);
    for (const previous of config.get('ENCRYPTION_PREVIOUS_KEYS', { infer: true })) {
      const key = toKey(decodeKey(previous));
      this.keys.set(key.id, key);
    }
  }

  encrypt(plaintext: string): string {
    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv(ALGORITHM, this.current.bytes, iv);
    const data = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    return [FORMAT_VERSION, this.current.id, iv, cipher.getAuthTag(), data]
      .map((part) => (typeof part === 'string' ? part : part.toString('base64url')))
      .join('.');
  }

  decrypt(ciphertext: string): string {
    const [version, keyId, iv, tag, data] = ciphertext.split('.');
    const key = keyId ? this.keys.get(keyId) : undefined;
    if (version !== FORMAT_VERSION || !key || !iv || !tag || data === undefined) {
      throw new Error('Cannot decrypt value: unknown format or encryption key');
    }
    const decipher = createDecipheriv(ALGORITHM, key.bytes, Buffer.from(iv, 'base64url'));
    decipher.setAuthTag(Buffer.from(tag, 'base64url'));
    return Buffer.concat([
      decipher.update(Buffer.from(data, 'base64url')),
      decipher.final(),
    ]).toString('utf8');
  }

  /** True when the value was encrypted with an older key (re-encrypt it). */
  needsReencryption(ciphertext: string): boolean {
    return ciphertext.split('.')[1] !== this.current.id;
  }
}

function decodeKey(base64: string): Buffer {
  const bytes = Buffer.from(base64, 'base64');
  if (bytes.length !== 32) throw new Error('Encryption keys must be 32 bytes, base64-encoded');
  return bytes;
}

function toKey(bytes: Buffer): Key {
  return { id: createHash('sha256').update(bytes).digest('hex').slice(0, 8), bytes };
}
