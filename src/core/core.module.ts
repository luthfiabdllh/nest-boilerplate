import { Module } from '@nestjs/common';
import { ConfigModule } from './config/config.module.js';
import { ContextModule } from './context/context.module.js';
import { DatabaseModule } from './database/database.module.js';
import { HealthModule } from './health/health.module.js';
import { HttpModule } from './http/http.module.js';
import { LoggerModule } from './logger/logger.module.js';
import { SecurityModule } from './security/security.module.js';

/**
 * Global infrastructure shared by every module. Import once, in AppModule.
 * Config comes first: the other modules read it in their factories.
 */
@Module({
  imports: [
    ConfigModule,
    LoggerModule,
    DatabaseModule,
    ContextModule,
    HttpModule,
    SecurityModule,
    HealthModule,
  ],
})
export class CoreModule {}
