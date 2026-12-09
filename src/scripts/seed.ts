import '../load-env.js';
import { CommandBus, QueryBus } from '@nestjs/cqrs';
import { NestFactory } from '@nestjs/core';
import { AppConfig } from '@core/config/app-config.js';
import { ProvisionCredentialCommand } from '@shared/contracts/auth/auth.contracts.js';
import {
  CreateUserCommand,
  FindUserByEmailQuery,
} from '@shared/contracts/users/users.contracts.js';
import { AppModule } from '../app.module.js';

/**
 * Creates the first admin from SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD.
 * Idempotent: does nothing when the user already exists.
 *
 *   npm run db:seed
 */
const log = (message: string) => console.info(`[seed] ${message}`);
const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });

try {
  const config: AppConfig = app.get(AppConfig);
  const email = config.get('SEED_ADMIN_EMAIL', { infer: true });
  const password = config.get('SEED_ADMIN_PASSWORD', { infer: true });
  if (!email || !password) {
    log('SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD not set: nothing to seed.');
  } else if (await app.get(QueryBus).execute(new FindUserByEmailQuery(email))) {
    log(`${email} already exists: skipped.`);
  } else {
    const commandBus = app.get(CommandBus);
    const user = await commandBus.execute(
      new CreateUserCommand({
        email,
        name: config.get('SEED_ADMIN_NAME', { infer: true }),
        role: 'admin',
        origin: 'seed',
      }),
    );
    await commandBus.execute(
      new ProvisionCredentialCommand(user.id, password, { emailVerified: true }),
    );
    log(`Admin ${email} created. Change the password after the first sign-in.`);
  }
} finally {
  await app.close();
}
