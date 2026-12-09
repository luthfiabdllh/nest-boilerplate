import { Controller, Post } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { Public } from '@core/security/decorators.js';
import { ThrottlePolicy } from '@core/security/throttle-policy.js';
import { nextIp } from './utils/accounts.js';
import { createTestApp } from './utils/test-app.js';

// The environment is validated once, when the app module is first imported.
vi.hoisted(() => {
  process.env.THROTTLE_AUTH_LIMIT = '2';
});

@Public()
@Controller('throttle-probe')
class ThrottleProbeController {
  @ThrottlePolicy('auth')
  @Post('sign-in')
  signIn() {
    return { ok: true };
  }
}

describe('throttle policies (e2e)', () => {
  let app: NestFastifyApplication;

  beforeAll(async () => {
    app = await createTestApp({ controllers: [ThrottleProbeController] });
  });

  afterAll(async () => {
    await app.close();
  });

  it('limits @ThrottlePolicy routes per IP with the configured limit', async () => {
    const ip = nextIp();
    const call = (remoteAddress: string) =>
      app.inject({ method: 'POST', url: '/v1/throttle-probe/sign-in', remoteAddress });

    expect((await call(ip)).statusCode).toBe(201);
    expect((await call(ip)).statusCode).toBe(201);
    const limited = await call(ip);
    expect(limited.statusCode).toBe(429);
    expect(limited.json()).toMatchObject({ error: { code: 'RATE_LIMITED' } });

    // Other clients keep their own budget
    expect((await call(nextIp())).statusCode).toBe(201);
  });
});
