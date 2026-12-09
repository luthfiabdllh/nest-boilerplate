import type { INestApplicationContext } from '@nestjs/common';
import { InMemoryMailTransport, MailTransport } from '@nestjs/mail';
import { OutboxRelay } from '@nestjs/outbox';

/**
 * Delivers every pending outbox message now (the background relay is off in
 * tests). Messages that fail are rescheduled with backoff and left pending.
 */
export async function flushOutbox(app: INestApplicationContext): Promise<void> {
  const relay = app.get(OutboxRelay);
  for (let round = 0; round < 20; round++) {
    const { claimed } = await relay.runOnce();
    if (claimed === 0) return;
  }
  throw new Error('flushOutbox(): messages keep coming after 20 rounds');
}

/** The in-memory mailbox (MAIL_TRANSPORT=memory in tests). */
export function mailbox(app: INestApplicationContext): InMemoryMailTransport {
  const transport = app.get(MailTransport);
  if (!(transport instanceof InMemoryMailTransport)) {
    throw new Error('Tests expect MAIL_TRANSPORT=memory');
  }
  return transport;
}
