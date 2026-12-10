import { Module } from '@nestjs/common';
import { CoreModule } from '@core/core.module.js';
import { AuditModule } from '@modules/audit/audit.module.js';
import { AuthModule } from '@modules/auth/auth.module.js';
import { NotificationsModule } from '@modules/notifications/notifications.module.js';
import { UsersModule } from '@modules/users/users.module.js';
import { LeadsModule } from '@modules/leads/leads.module.js';
// generator:module-imports

@Module({
  imports: [
    CoreModule,
    // Feature modules (src/modules/*)
    UsersModule,
    AuthModule,
    AuditModule,
    NotificationsModule,
    LeadsModule,
    // generator:modules
  ],
})
export class AppModule {}
