import { Controller, Get, Res, ServiceUnavailableException, VERSION_NEUTRAL } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { HealthCheck, HealthCheckService } from '@nestjs/terminus';
import { SkipThrottle } from '@nestjs/throttler';
import type { FastifyReply } from 'fastify';
import { AppConfig } from '../config/app-config.js';
import { RawResponse } from '../http/raw-response.decorator.js';
import { OutboxHealthIndicator } from './outbox.health.js';
import { Public } from '../security/decorators.js';
import { DatabaseHealthIndicator } from './database.health.js';

/**
 * - `GET /health/live`  — the process is up (no dependencies checked), with the
 *   running version (APP_VERSION, set by the release build) for deploy checks.
 * - `GET /health/ready` — database reachable and outbox not stuck; 503 otherwise.
 * Public, not versioned, not enveloped, not rate limited.
 */
@ApiExcludeController()
@Public()
@RawResponse()
@SkipThrottle()
@Controller({ path: 'health', version: VERSION_NEUTRAL })
export class HealthController {
  constructor(
    private readonly config: AppConfig,
    private readonly health: HealthCheckService,
    private readonly database: DatabaseHealthIndicator,
    private readonly outbox: OutboxHealthIndicator,
  ) {}

  @Get('live')
  live() {
    return { status: 'ok', version: this.config.get('APP_VERSION', { infer: true }) };
  }

  @Get('ready')
  @HealthCheck()
  async ready(@Res({ passthrough: true }) reply: FastifyReply) {
    try {
      return await this.health.check([() => this.database.check(), () => this.outbox.check()]);
    } catch (error) {
      if (error instanceof ServiceUnavailableException) {
        void reply.status(503);
        return error.getResponse();
      }
      throw error;
    }
  }
}
