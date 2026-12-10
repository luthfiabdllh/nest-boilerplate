import { Injectable } from '@nestjs/common';
import { CommandBus } from '@nestjs/cqrs';
import { OnOutboxMessage, type OutboxHandlerContext } from '@nestjs/outbox';
import { OutboxConsumerTransaction } from '@core/outbox/outbox-consumer-transaction.js';
import { RevokeUserSessionsCommand } from '@shared/contracts/auth/auth.contracts.js';
import type { IntegrationEvent } from '@shared/contracts/integration-event.js';
import {
  type UserCreatedPayload,
  type UserDeletedPayload,
  UserEvents,
  type UserPurgedPayload,
  type UserStatusChangedPayload,
} from '@shared/contracts/users/users.events.js';
import { EraseUserAuthDataCommand } from '../application/commands/erase-user-auth-data.command.js';
import { StartPasswordSetupCommand } from '../application/commands/passwords.commands.js';

/** Reactions of `auth` to `users` events (exactly once each). */
@Injectable()
export class UsersEventsConsumer {
  constructor(
    private readonly commandBus: CommandBus,
    private readonly consumerTx: OutboxConsumerTransaction,
  ) {}

  /** Users created by an admin have no password: email them a setup link. */
  @OnOutboxMessage(UserEvents.created, { consumer: 'auth-password-setup' })
  async onUserCreated(event: IntegrationEvent<UserCreatedPayload>, ctx: OutboxHandlerContext) {
    if (event.payload.origin !== 'admin') return;
    await this.consumerTx.processOnce(ctx, () =>
      this.commandBus.execute(new StartPasswordSetupCommand(event.payload.userId)),
    );
  }

  /**
   * Safety net: sessions are already revoked synchronously by the users
   * module; this covers a crash between its commit and that call.
   */
  @OnOutboxMessage([UserEvents.deleted, UserEvents.statusChanged], {
    consumer: 'auth-session-cleanup',
  })
  async onUserDisabled(
    event: IntegrationEvent<UserDeletedPayload | UserStatusChangedPayload>,
    ctx: OutboxHandlerContext,
  ) {
    const disabled =
      event.type === UserEvents.deleted ||
      (event.payload as UserStatusChangedPayload).to === 'inactive';
    if (!disabled) return;
    await this.consumerTx.processOnce(ctx, () =>
      this.commandBus.execute(
        new RevokeUserSessionsCommand(
          event.payload.userId,
          event.type === UserEvents.deleted ? 'user_deleted' : 'user_deactivated',
        ),
      ),
    );
  }

  /** Retention purge (ADR 0010): the user no longer exists anywhere. */
  @OnOutboxMessage(UserEvents.purged, { consumer: 'auth-user-purge' })
  async onUserPurged(event: IntegrationEvent<UserPurgedPayload>, ctx: OutboxHandlerContext) {
    await this.consumerTx.processOnce(ctx, () =>
      this.commandBus.execute(new EraseUserAuthDataCommand(event.payload.userId)),
    );
  }
}
