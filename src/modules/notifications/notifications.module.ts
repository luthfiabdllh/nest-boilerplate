import { Module } from '@nestjs/common';
import { AppConfig } from '@core/config/app-config.js';
import {
  NOTIFICATIONS_SETTINGS,
  type NotificationsSettings,
} from './application/notifications-settings.js';
import { AuthEmailsConsumer } from './infrastructure/auth-emails.consumer.js';
import {
  EmailVerificationMail,
  PasswordResetMail,
  PasswordSetupMail,
} from './infrastructure/mail/account.mails.js';
import { InvitationMail } from './infrastructure/mail/invitation.mail.js';
import { UserEmailsConsumer } from './infrastructure/user-emails.consumer.js';

/**
 * Outgoing emails. Consumes other modules' outbox events and sends mail
 * classes (React Email templates in `infrastructure/mail`). No tables, no
 * HTTP routes.
 *
 * Adding an email: a component + `Mailable` class in `infrastructure/mail`,
 * a method on a consumer subscribed to the event, register both here.
 */
@Module({
  providers: [
    InvitationMail,
    PasswordResetMail,
    PasswordSetupMail,
    EmailVerificationMail,
    UserEmailsConsumer,
    AuthEmailsConsumer,
    {
      provide: NOTIFICATIONS_SETTINGS,
      inject: [AppConfig],
      useFactory: (config: AppConfig): NotificationsSettings => ({
        appName: config.get('APP_NAME', { infer: true }),
        appUrl: config.get('APP_URL', { infer: true }),
      }),
    },
  ],
})
export class NotificationsModule {}
