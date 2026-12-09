import { Injectable, Logger } from '@nestjs/common';
import { OutboxDeadLetters, OutboxInbox } from '@nestjs/outbox';
import { Cron, CronExpression } from '@nestjs/schedule';
import { AppConfig } from '../config/config.module.js';

const DAY_MS = 86_400_000;

/**
 * Published messages are removed by the relay; the consumers' inbox records
 * and the dead letters are kept until pruned here (daily, on every instance —
 * pruning is idempotent).
 *
 * Keep the inbox longer than a dead letter may wait to be requeued: a
 * requeued message keeps its id, and the inbox is what recognizes it.
 */
@Injectable()
export class OutboxRetention {
  private readonly logger = new Logger(OutboxRetention.name);

  constructor(
    private readonly inbox: OutboxInbox,
    private readonly deadLetters: OutboxDeadLetters,
    private readonly config: AppConfig,
  ) {}

  @Cron(CronExpression.EVERY_DAY_AT_3AM)
  async prune(): Promise<void> {
    const deadLetterDays = this.config.get('OUTBOX_DEAD_LETTER_RETENTION_DAYS', { infer: true });
    const inboxDays = this.config.get('OUTBOX_INBOX_RETENTION_DAYS', { infer: true });

    const purged = await this.deadLetters.purge({
      failedBefore: new Date(Date.now() - deadLetterDays * DAY_MS),
    });
    const pruned = await this.inbox.prune(`${inboxDays}d`);
    this.logger.log(
      `Outbox retention: purged ${purged} dead letters, pruned ${pruned} inbox records`,
    );
  }
}
