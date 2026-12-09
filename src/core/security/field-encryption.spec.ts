import { randomBytes } from 'node:crypto';
import type { AppConfig } from '../config/app-config.js';
import { FieldEncryption } from './field-encryption.js';

const key = () => randomBytes(32).toString('base64');
const config = (current?: string, previous: string[] = []) =>
  ({
    get: (name: string) => (name === 'ENCRYPTION_KEY' ? current : previous),
  }) as unknown as AppConfig;

describe('FieldEncryption', () => {
  it('round-trips and never repeats a ciphertext', () => {
    const encryption = new FieldEncryption(config(key()));
    const a = encryption.encrypt('JBSWY3DPEHPK3PXP');
    const b = encryption.encrypt('JBSWY3DPEHPK3PXP');
    expect(a).not.toBe(b);
    expect(a).not.toContain('JBSWY3DPEHPK3PXP');
    expect(encryption.decrypt(a)).toBe('JBSWY3DPEHPK3PXP');
  });

  it('detects tampering', () => {
    const encryption = new FieldEncryption(config(key()));
    const parts = encryption.encrypt('secret').split('.');
    parts[4] = Buffer.from('other').toString('base64url');
    expect(() => encryption.decrypt(parts.join('.'))).toThrow();
  });

  it('decrypts values of a previous key after a rotation', () => {
    const oldKey = key();
    const written = new FieldEncryption(config(oldKey)).encrypt('secret');

    const rotated = new FieldEncryption(config(key(), [oldKey]));
    expect(rotated.decrypt(written)).toBe('secret');
    expect(rotated.needsReencryption(written)).toBe(true);
    expect(rotated.needsReencryption(rotated.encrypt('x'))).toBe(false);

    expect(() => new FieldEncryption(config(key())).decrypt(written)).toThrow(/encryption key/);
  });

  it('rejects keys of the wrong size', () => {
    expect(() => new FieldEncryption(config('c2hvcnQ='))).toThrow(/32 bytes/);
  });
});
