import { InvalidEnvironmentError, parseEnv } from './env.js';

const base = {
  APP_URL: 'http://localhost:3000',
  DATABASE_URL: 'postgresql://app:app@localhost:5432/app',
};

const production = {
  ...base,
  NODE_ENV: 'production',
  MAIL_TRANSPORT: 'smtp',
  SMTP_URL: 'smtp://mail:587',
  JWT_PRIVATE_KEY: 'base64-pem',
  ENCRYPTION_KEY: 'base64-key',
};

describe('parseEnv', () => {
  it('applies defaults and coerces values', () => {
    const env = parseEnv({
      ...base,
      PORT: '5000',
      TRUST_PROXY: 'true',
      CORS_ORIGINS: 'a.com, b.com',
    });
    expect(env).toMatchObject({
      NODE_ENV: 'development',
      PORT: 5000,
      TRUST_PROXY: true,
      CORS_ORIGINS: ['a.com', 'b.com'],
      THROTTLE_LIMIT: 100,
      THROTTLE_AUTH_LIMIT: 10,
      THROTTLE_EMAIL_LIMIT: 5,
      THROTTLE_REFRESH_LIMIT: 30,
    });
  });

  it('accepts only a safe SMTP_STARTTLS mode', () => {
    expect(parseEnv(base).SMTP_STARTTLS).toBeUndefined();
    expect(parseEnv({ ...base, SMTP_STARTTLS: 'opportunistic' }).SMTP_STARTTLS).toBe(
      'opportunistic',
    );
    expect(() => parseEnv({ ...base, SMTP_STARTTLS: 'never' })).toThrow(/SMTP_STARTTLS/);
  });

  it('reads TRUST_PROXY as a boolean or a list of addresses', () => {
    expect(parseEnv(base).TRUST_PROXY).toBe(false);
    expect(parseEnv({ ...base, TRUST_PROXY: 'false' }).TRUST_PROXY).toBe(false);
    expect(parseEnv({ ...base, TRUST_PROXY: '127.0.0.1, ::1,10.0.0.0/8' }).TRUST_PROXY).toEqual([
      '127.0.0.1',
      '::1',
      '10.0.0.0/8',
    ]);
    expect(() => parseEnv({ ...base, TRUST_PROXY: 'yes please' })).toThrow(/TRUST_PROXY/);
  });

  it('enables Swagger by default everywhere except production', () => {
    expect(parseEnv(base).SWAGGER_ENABLED).toBe(true);
    expect(parseEnv(production).SWAGGER_ENABLED).toBe(false);
    expect(parseEnv({ ...production, SWAGGER_ENABLED: 'true' }).SWAGGER_ENABLED).toBe(true);
  });

  it('requires a real mail transport in production', () => {
    expect(() => parseEnv({ ...production, MAIL_TRANSPORT: 'log' })).toThrow(/MAIL_TRANSPORT/);
    expect(() => parseEnv({ ...base, MAIL_TRANSPORT: 'smtp' })).toThrow(/SMTP_URL/);
  });

  it('requires a signing key in production only', () => {
    const { JWT_PRIVATE_KEY: _key, ...withoutKey } = production;
    expect(() => parseEnv(withoutKey)).toThrow(/JWT_PRIVATE_KEY/);
    expect(parseEnv(base).JWT_PRIVATE_KEY).toBeUndefined();
  });

  it('defaults the OAuth redirect to the Next.js callback route', () => {
    expect(parseEnv(base).OAUTH_REDIRECT_URIS).toEqual([
      'http://localhost:3000/api/auth/oauth/google/callback',
    ]);
    expect(() => parseEnv({ ...base, GOOGLE_CLIENT_ID: 'id' })).toThrow(/GOOGLE_CLIENT_SECRET/);
  });

  it('lists every invalid variable in one error', () => {
    expect(() => parseEnv({ PORT: 'abc' })).toThrow(InvalidEnvironmentError);
    try {
      parseEnv({ PORT: 'abc' });
    } catch (error) {
      const message = (error as Error).message;
      expect(message).toContain('PORT');
      expect(message).toContain('APP_URL');
      expect(message).toContain('DATABASE_URL');
    }
  });
});
