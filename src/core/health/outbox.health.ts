import { Injectable } from '@nestjs/common';
import { OutboxRelay } from '@nestjs/outbox';
import { HealthIndicatorService } from '@nestjs/terminus';
import { AppConfig } from '../config/config.module.js';

/**
 * Reports the outbox backlog in `/health/ready`.
 *
 * Down only when events are stuck (the oldest pending one waited longer than
 * OUTBOX_MAX_LAG_SECONDS). Dead letters are reported but do not fail
 * readiness: taking instances out of the load balancer would not fix them —
 * alert on `deadLetters` instead.
 */
@Injectable()
export class OutboxHealthIndicator {
  constructor(
    private readonly relay: OutboxRelay,
    private readonly indicator: HealthIndicatorService,
    private readonly config: AppConfig,
  ) {}

  async check(key = 'outbox') {
    const session = this.indicator.check(key);
    try {
      const stats = await this.relay.stats();
      const details = {
        pending: stats.pending,
        deadLetters: stats.deadLetters,
        lagSeconds: Math.round(stats.lagMs / 1000),
        relayRunning: this.relay.running,
      };
      const maxLag = this.config.get('OUTBOX_MAX_LAG_SECONDS', { infer: true });
      return details.lagSeconds > maxLag ? session.down(details) : session.up(details);
    } catch (error) {
      return session.down({ message: error instanceof Error ? error.message : 'unavailable' });
    }
  }
}
