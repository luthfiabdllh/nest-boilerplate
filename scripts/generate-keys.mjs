#!/usr/bin/env node
// Generates the secrets of the app: the RS256 key pair that signs access
// tokens, and the key that encrypts 2FA secrets.
//   npm run keys:generate            → prints the env lines to paste into .env / your secret store
//   npm run keys:generate -- 2027-01 → custom key id (default: current year-month)
import { generateKeyPairSync, randomBytes } from 'node:crypto';

const kid = process.argv[2] ?? new Date().toISOString().slice(0, 7);
const { privateKey, publicKey } = generateKeyPairSync('rsa', {
  modulusLength: 3072,
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
});
const b64 = (pem) => Buffer.from(pem, 'utf8').toString('base64');

console.log(`# Signing key (keep secret) — kid ${kid}`);
console.log(`JWT_KID=${kid}`);
console.log(`JWT_PRIVATE_KEY=${b64(privateKey)}`);
console.log('');
console.log('# Public key — needed only when rotating: add it to JWT_PREVIOUS_PUBLIC_KEYS');
console.log(`# {"kid":"${kid}","publicKey":"${b64(publicKey)}"}`);

console.log('');
console.log('# Field encryption key for 2FA secrets (keep secret)');
console.log(`ENCRYPTION_KEY=${randomBytes(32).toString('base64')}`);
