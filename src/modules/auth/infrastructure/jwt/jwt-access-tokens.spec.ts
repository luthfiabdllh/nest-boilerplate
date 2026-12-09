import { createLocalJWKSet, jwtVerify, SignJWT } from 'jose';
import { generateKeyPairSync } from 'node:crypto';
import type { AppConfig } from '@core/config/app-config.js';
import type { SessionRepository } from '../../domain/auth.repositories.js';
import type { SessionRecord } from '../../domain/session.js';
import { JwtAccessTokens } from './jwt-access-tokens.js';
import { SigningKeys } from './signing-keys.js';

const pem = () => {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    publicKeyEncoding: { type: 'spki', format: 'pem' },
  });
  return {
    privateKey: Buffer.from(privateKey).toString('base64'),
    publicKey: Buffer.from(publicKey).toString('base64'),
  };
};

const configWith = (values: Record<string, unknown>) =>
  ({ get: (key: string) => values[key] }) as unknown as AppConfig;

const baseConfig = {
  JWT_KID: 'k2',
  JWT_ISSUER: 'https://api.test',
  JWT_AUDIENCE: 'web',
  ACCESS_TOKEN_TTL: 900,
};

const activeSession: SessionRecord = {
  id: 's-1',
  userId: 'u-1',
  expiresAt: new Date(Date.now() + 3_600_000),
  lastUsedAt: new Date(),
  revokedAt: null,
  ip: null,
  userAgent: null,
  createdAt: new Date(),
};

const claims = { userId: 'u-1', email: 'a@b.co', role: 'admin', name: 'Ann', sessionId: 's-1' };

async function setup(sessions: Record<string, SessionRecord> = { 's-1': activeSession }) {
  const current = pem();
  const previous = pem();
  const config = configWith({
    ...baseConfig,
    JWT_PRIVATE_KEY: current.privateKey,
    JWT_PREVIOUS_PUBLIC_KEYS: JSON.stringify([{ kid: 'k1', publicKey: previous.publicKey }]),
  });
  const keys = new SigningKeys(config);
  await keys.onModuleInit();
  const repo = {
    findById: async (id: string) => sessions[id] ?? null,
  } as unknown as SessionRepository;
  return { tokens: new JwtAccessTokens(keys, repo, config), keys };
}

describe('JwtAccessTokens', () => {
  it('issues tokens that next-boilerplate can verify through the JWKS', async () => {
    const { tokens, keys } = await setup();
    const { token, expiresIn } = await tokens.issue(claims);
    expect(expiresIn).toBe(900);

    const { payload, protectedHeader } = await jwtVerify(token, createLocalJWKSet(keys.jwks), {
      issuer: 'https://api.test',
      audience: 'web',
    });
    expect(protectedHeader).toMatchObject({ alg: 'RS256', kid: 'k2' });
    expect(payload).toMatchObject({
      sub: 'u-1',
      userId: 'u-1',
      email: 'a@b.co',
      role: 'admin',
      name: 'Ann',
      sid: 's-1',
    });
    expect(keys.jwks.keys.map((k) => k.kid)).toEqual(['k2', 'k1']);
    expect(JSON.stringify(keys.jwks)).not.toMatch(/"d":/); // no private parts
  });

  it('verifies only while the session is active', async () => {
    const { tokens } = await setup();
    const { token } = await tokens.issue(claims);
    expect(await tokens.verify(token)).toEqual({
      userId: 'u-1',
      role: 'admin',
      email: 'a@b.co',
      name: 'Ann',
      sessionId: 's-1',
    });

    const revoked = await setup({ 's-1': { ...activeSession, revokedAt: new Date() } });
    const { token: other } = await revoked.tokens.issue(claims);
    expect(await revoked.tokens.verify(other)).toBeNull();
  });

  it('rejects tampered, foreign and malformed tokens', async () => {
    const { tokens } = await setup();
    const { token } = await tokens.issue(claims);
    const [header, , signature] = token.split('.');
    const forged = Buffer.from(
      JSON.stringify({ ...claims, role: 'admin', userId: 'u-2' }),
    ).toString('base64url');
    expect(await tokens.verify(`${header}.${forged}.${signature}`)).toBeNull();
    expect(await tokens.verify('not.a.jwt')).toBeNull();

    const stranger = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey;
    const foreign = await new SignJWT({ userId: 'u-1', role: 'admin', sid: 's-1' })
      .setProtectedHeader({ alg: 'RS256', kid: 'k2' })
      .setIssuer('https://api.test')
      .setAudience('web')
      .setExpirationTime('5m')
      .sign(stranger);
    expect(await tokens.verify(foreign)).toBeNull();
  });

  it('keeps accepting tokens of the previous key after a rotation', async () => {
    const oldPair = pem();
    const newPair = pem();
    const repo = { findById: async () => activeSession } as unknown as SessionRepository;

    const before = configWith({
      ...baseConfig,
      JWT_KID: 'old',
      JWT_PRIVATE_KEY: oldPair.privateKey,
    });
    const beforeKeys = new SigningKeys(before);
    await beforeKeys.onModuleInit();
    const { token } = await new JwtAccessTokens(beforeKeys, repo, before).issue(claims);

    const after = configWith({
      ...baseConfig,
      JWT_KID: 'new',
      JWT_PRIVATE_KEY: newPair.privateKey,
      JWT_PREVIOUS_PUBLIC_KEYS: JSON.stringify([{ kid: 'old', publicKey: oldPair.publicKey }]),
    });
    const afterKeys = new SigningKeys(after);
    await afterKeys.onModuleInit();
    const rotated = new JwtAccessTokens(afterKeys, repo, after);
    expect(await rotated.verify(token)).toMatchObject({ userId: 'u-1' });

    const dropped = configWith({
      ...baseConfig,
      JWT_KID: 'new',
      JWT_PRIVATE_KEY: newPair.privateKey,
    });
    const droppedKeys = new SigningKeys(dropped);
    await droppedKeys.onModuleInit();
    expect(await new JwtAccessTokens(droppedKeys, repo, dropped).verify(token)).toBeNull();
  });
});
