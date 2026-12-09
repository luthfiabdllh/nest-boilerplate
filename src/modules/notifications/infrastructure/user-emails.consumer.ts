import { Injectable } from '@nestjs/common';
import { Mailer } from '@nestjs/mail';
import { OnOutboxMessage, type OutboxHandlerContext } from '@nestjs/outbox';
import type { IntegrationEvent } from '@shared/contracts/integration-event.js';
import { type InvitationCreatedPayload, UserEvents } from '@shared/contracts/users/users.events.js';
import { InvitationMail } from './mail/invitation.mail.js';
import { sendFromOutbox } from './send-mail.js';

/**
 * Emails triggered by `users` events. Delivery is at least once: the inbox
 * skips messages already sent successfully, and the message id is passed as
 * the provider idempotency key where supported.
 */
@Injectable()
export class UserEmailsConsumer {
  constructor(private readonly mailer: Mailer) {}

  @OnOutboxMessage(UserEvents.invitationCreated, { consumer: 'invitation-email' })
  async sendInvitation(
    event: IntegrationEvent<InvitationCreatedPayload>,
    ctx: OutboxHandlerContext,
  ): Promise<void> {
    const { email, token, role, expiresAt } = event.payload;
    await sendFromOutbox(ctx, () =>
      this.mailer.send(InvitationMail, {
        to: email,
        data: { token, role, expiresAt },
        idempotencyKey: ctx.message.id,
        signal: ctx.signal,
      }),
    );
  }
}
