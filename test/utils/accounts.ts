import type { INestApplicationContext } from '@nestjs/common';
import { CommandBus } from '@nestjs/cqrs';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { ProvisionCredentialCommand } from '../../src/shared/contracts/auth/auth.contracts.js';
import type { UserDto } from '../../src/shared/contracts/users/user.dto.js';
import { CreateUserCommand } from '../../src/shared/contracts/users/users.contracts.js';
import type { Role } from '../../src/shared/rbac/rbac.js';

export const PASSWORD = 'correct-horse-battery';

/** A user who can sign in right away (verified email, known password). */
export async function createAccount(
  app: INestApplicationContext,
  email: string,
  role: Role = 'user',
  password = PASSWORD,
): Promise<UserDto> {
  const bus = app.get(CommandBus);
  const user = await bus.execute(
    new CreateUserCommand({
      email,
      name: email.split('@')[0]!.padEnd(2, 'x'),
      role,
      origin: 'seed',
    }),
  );
  await bus.execute(new ProvisionCredentialCommand(user.id, password, { emailVerified: true }));
  return user;
}

let ipCounter = 0;
/** A fresh client IP per call, so per-IP rate limits don't leak between tests. */
export function nextIp(): string {
  ipCounter += 1;
  return `10.0.${Math.floor(ipCounter / 250)}.${(ipCounter % 250) + 1}`;
}

export interface Tokens {
  accessToken: string;
  refreshToken: string;
}

export async function login(
  app: NestFastifyApplication,
  email: string,
  password = PASSWORD,
): Promise<Tokens> {
  const res = await app.inject({
    method: 'POST',
    url: '/v1/auth/login',
    payload: { email, password },
    remoteAddress: nextIp(),
  });
  if (res.statusCode !== 200) throw new Error(`login failed: ${res.statusCode} ${res.body}`);
  return res.json<{ data: Tokens }>().data;
}

export const auth = (token: string) => ({ authorization: `Bearer ${token}` });
