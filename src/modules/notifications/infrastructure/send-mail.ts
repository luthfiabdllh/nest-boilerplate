import { MailError } from '@nestjs/mail';
import { NonRetryableMessageError } from '@nestjs/outbox';

/**
 * Runs a mail send from an outbox consumer. Permanent failures (bad address,
 * rejected content) are dead-lettered at once instead of being retried for
 * hours; transient ones are retried by the outbox with backoff.
 */
export async function sendFromOutbox(send: () => Promise<unknown>): Promise<void> {
  try {
    await send();
  } catch (error) {
    if (error instanceof MailError && error.permanent) {
      throw new NonRetryableMessageError(error.message, { cause: error });
    }
    throw error;
  }
}
