import { MailError } from '@nestjs/mail';
import { NonRetryableMessageError, type OutboxHandlerContext } from '@nestjs/outbox';
import { outboxSpanAttributes } from '@core/outbox/outbox-consumer-transaction.js';
import { withSpan } from '@core/observability/tracing.js';

/**
 * Runs a mail send from an outbox consumer. Permanent failures (bad address,
 * rejected content) are dead-lettered at once instead of being retried for
 * hours; transient ones are retried by the outbox with backoff.
 */
export function sendFromOutbox(
  ctx: OutboxHandlerContext,
  send: () => Promise<unknown>,
): Promise<void> {
  return withSpan(`outbox ${ctx.consumer}`, outboxSpanAttributes(ctx), async () => {
    try {
      await send();
    } catch (error) {
      if (error instanceof MailError && error.permanent) {
        throw new NonRetryableMessageError(error.message, { cause: error });
      }
      throw error;
    }
  });
}
