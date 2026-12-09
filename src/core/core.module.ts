import { Module } from '@nestjs/common';
import { CqrsModule } from '@nestjs/cqrs';
import { ScheduleModule } from '@nestjs/schedule';
import { ConfigModule } from './config/config.module.js';
import { ContextModule } from './context/context.module.js';
import { DatabaseModule } from './database/database.module.js';
import { HealthModule } from './health/health.module.js';
import { HttpModule } from './http/http.module.js';
import { LoggerModule } from './logger/logger.module.js';
import { MailModule } from './mail/mail.module.js';
import { ObservabilityModule } from './observability/observability.module.js';
import { OutboxModule } from './outbox/outbox.module.js';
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
    CqrsModule.forRoot(),
    ScheduleModule.forRoot(),
    OutboxModule,
    ObservabilityModule,
    MailModule,
    HttpModule,
    SecurityModule,
    HealthModule,
  ],
})
export class CoreModule {}
