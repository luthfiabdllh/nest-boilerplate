import { InvalidEnvironmentError, parseEnv } from './env.js';

const base = {
  APP_URL: 'http://localhost:3000',
  DATABASE_URL: 'postgresql://app:app@localhost:5432/app',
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
    });
  });

  it('enables Swagger by default everywhere except production', () => {
    expect(parseEnv(base).SWAGGER_ENABLED).toBe(true);
    expect(parseEnv({ ...base, NODE_ENV: 'production' }).SWAGGER_ENABLED).toBe(false);
    expect(
      parseEnv({ ...base, NODE_ENV: 'production', SWAGGER_ENABLED: 'true' }).SWAGGER_ENABLED,
    ).toBe(true);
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
