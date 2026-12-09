import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AppConfig } from '../config/config.module.js';
import { AuthenticationGuard } from './authentication.guard.js';
import { PermissionGuard } from './permission.guard.js';

/**
 * Global guards, in this order:
 * 1. ThrottlerGuard       rate limit per client IP (in-memory: per instance;
 *                         behind a proxy set TRUST_PROXY=true)
 * 2. AuthenticationGuard  Bearer token required unless `@Public()`
 * 3. PermissionGuard      `@RequirePermissions(...)`
 */
@Module({
  imports: [
    ThrottlerModule.forRootAsync({
      inject: [AppConfig],
      useFactory: (config: AppConfig) => ({
        throttlers: [
          {
            name: 'default',
            ttl: config.get('THROTTLE_TTL_SECONDS', { infer: true }) * 1000,
            limit: config.get('THROTTLE_LIMIT', { infer: true }),
          },
        ],
      }),
    }),
  ],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: AuthenticationGuard },
    { provide: APP_GUARD, useClass: PermissionGuard },
  ],
})
export class SecurityModule {}
