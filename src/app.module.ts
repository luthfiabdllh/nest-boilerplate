import { Module } from '@nestjs/common';
import { CoreModule } from '@core/core.module.js';
import { AuditModule } from '@modules/audit/audit.module.js';
import { NotificationsModule } from '@modules/notifications/notifications.module.js';
import { UsersModule } from '@modules/users/users.module.js';

@Module({
  imports: [
    CoreModule,
    // Feature modules (src/modules/*)
    UsersModule,
    AuditModule,
    NotificationsModule,
  ],
})
export class AppModule {}
