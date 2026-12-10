import { Global, Logger, Module } from '@nestjs/common';
import {
  InMemoryMailTransport,
  LogMailTransport,
  MailModule as NestMailModule,
  type MailTransport,
  SmtpTransport,
} from '@nestjs/mail';
import { AppConfig } from '../config/app-config.js';

function createTransport(config: AppConfig): MailTransport {
  switch (config.get('MAIL_TRANSPORT', { infer: true })) {
    case 'smtp':
      return new SmtpTransport({
        url: config.get('SMTP_URL', { infer: true }),
        startTls: config.get('SMTP_STARTTLS', { infer: true }),
        pool: true,
      });
    case 'memory':
      return new InMemoryMailTransport();
    case 'log':
      return new LogMailTransport({ body: true, logger: new Logger('Mail') });
  }
}

/**
 * Email delivery (`@nestjs/mail`). Inject `Mailer` and send a mail class:
 * `mailer.send(InvitationMail, { to, data })`. Mail classes render React
 * Email components (see `src/modules/notifications`).
 *
 * MAIL_TRANSPORT: `smtp` (Mailpit in development, a real provider in
 * production), `log` (prints mails to the console), `memory` (tests — inject
 * `MailTransport` and cast to `InMemoryMailTransport` to assert).
 */
@Global()
@Module({
  imports: [
    NestMailModule.forRootAsync({
      inject: [AppConfig],
      useFactory: (config: AppConfig) => ({
        transport: createTransport(config),
        from: config.get('MAIL_FROM', { infer: true }),
      }),
    }),
  ],
})
export class MailModule {}
