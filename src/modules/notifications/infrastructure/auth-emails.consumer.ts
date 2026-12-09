import { Injectable } from '@nestjs/common';
import { Mailer } from '@nestjs/mail';
import { OnOutboxMessage, type OutboxHandlerContext } from '@nestjs/outbox';
import {
  AuthEvents,
  type EmailVerificationRequestedPayload,
  type PasswordResetRequestedPayload,
} from '@shared/contracts/auth/auth.events.js';
import type { IntegrationEvent } from '@shared/contracts/integration-event.js';
import {
  EmailVerificationMail,
  PasswordResetMail,
  PasswordSetupMail,
} from './mail/account.mails.js';
import { sendFromOutbox } from './send-mail.js';

/** Emails triggered by `auth` events (at least once; see UserEmailsConsumer). */
@Injectable()
export class AuthEmailsConsumer {
  constructor(private readonly mailer: Mailer) {}

  @OnOutboxMessage(AuthEvents.passwordResetRequested, { consumer: 'password-reset-email' })
  async sendPasswordLink(
    event: IntegrationEvent<PasswordResetRequestedPayload>,
    ctx: OutboxHandlerContext,
  ): Promise<void> {
    const { email, name, token, expiresAt, purpose } = event.payload;
    const options = {
      to: email,
      data: { name, token, expiresAt },
      idempotencyKey: ctx.message.id,
      signal: ctx.signal,
    };
    await sendFromOutbox(ctx, () =>
      purpose === 'password_setup'
        ? this.mailer.send(PasswordSetupMail, options)
        : this.mailer.send(PasswordResetMail, options),
    );
  }

  @OnOutboxMessage(AuthEvents.emailVerificationRequested, { consumer: 'email-verification-email' })
  async sendVerification(
    event: IntegrationEvent<EmailVerificationRequestedPayload>,
    ctx: OutboxHandlerContext,
  ): Promise<void> {
    const { email, name, token, expiresAt } = event.payload;
    await sendFromOutbox(ctx, () =>
      this.mailer.send(EmailVerificationMail, {
        to: email,
        data: { name, token, expiresAt },
        idempotencyKey: ctx.message.id,
        signal: ctx.signal,
      }),
    );
  }
}
