import { type CanActivate, type ExecutionContext, Injectable, Logger } from '@nestjs/common';
import { createHash, timingSafeEqual } from 'node:crypto';
import { AppConfig } from '@core/config/app-config.js';
import { InvalidApiKeyError } from '../domain/lead.errors.js';

const digest = (value: string) => createHash('sha256').update(value).digest();

/**
 * Machine-to-machine access for the website: `X-Api-Key` must be one of
 * LEADS_API_KEYS (comma-separated, so keys can be rotated without downtime).
 * Compared in constant time; with no key configured the endpoint is closed.
 */
@Injectable()
export class LeadsApiKeyGuard implements CanActivate {
  private readonly logger = new Logger(LeadsApiKeyGuard.name);
  private readonly keys: Buffer[];

  constructor(config: AppConfig) {
    this.keys = (config.get('LEADS_API_KEYS', { infer: true }) ?? []).map(digest);
    if (this.keys.length === 0) {
      this.logger.warn('LEADS_API_KEYS is not set: POST /v1/leads refuses every request');
    }
  }

  canActivate(context: ExecutionContext): boolean {
    const header = context.switchToHttp().getRequest<{ headers: Record<string, unknown> }>()
      .headers['x-api-key'];
    const presented = typeof header === 'string' ? digest(header) : null;
    // Check every key so the time taken does not reveal which one matched
    const valid = this.keys.reduce(
      (match, key) => (presented !== null && timingSafeEqual(key, presented)) || match,
      false,
    );
    if (!valid) throw new InvalidApiKeyError();
    return true;
  }
}
