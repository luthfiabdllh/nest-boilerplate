import { Global, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import { AppThrottlerGuard } from './app-throttler.guard.js';
import { AppConfig } from '../config/app-config.js';
import { AuthenticationGuard } from './authentication.guard.js';
import { FieldEncryption } from './field-encryption.js';
import { PermissionGuard } from './permission.guard.js';

/**
 * Global guards, in this order:
 * 1. AppThrottlerGuard    rate limit per client IP (in-memory: per instance;
 *                         behind a proxy set TRUST_PROXY=true)
 * 2. AuthenticationGuard  Bearer token required unless `@Public()`
 * 3. PermissionGuard      `@RequirePermissions(...)`
 *
 * Also provides FieldEncryption (AES-256-GCM for secrets stored in the database).
 */
@Global()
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
    { provide: APP_GUARD, useClass: AppThrottlerGuard },
    { provide: APP_GUARD, useClass: AuthenticationGuard },
    { provide: APP_GUARD, useClass: PermissionGuard },
    FieldEncryption,
  ],
  exports: [FieldEncryption],
})
export class SecurityModule {}
