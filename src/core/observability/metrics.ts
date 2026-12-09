import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { OutboxRelay } from '@nestjs/outbox';
import type { FastifyInstance } from 'fastify';
import { createServer, type Server } from 'node:http';
import { collectDefaultMetrics, Counter, Gauge, Histogram, Registry } from 'prom-client';
import { AppConfig } from '../config/app-config.js';

/**
 * Prometheus metrics, served on METRICS_PORT (not the API port): keep that
 * port on the internal network only.
 *
 * - process / Node.js runtime (CPU, memory, event loop lag, GC)
 * - http_request_duration_seconds{method,route,status_code}
 * - outbox_pending_messages, outbox_dead_letters, outbox_lag_seconds
 *
 * Add a business metric: inject MetricsService and register it on `registry`.
 */
@Injectable()
export class MetricsService implements OnModuleInit, OnApplicationBootstrap, OnApplicationShutdown {
  readonly registry = new Registry();
  private readonly logger = new Logger(MetricsService.name);
  private server?: Server;

  readonly httpDuration = new Histogram({
    name: 'http_request_duration_seconds',
    help: 'HTTP request duration, by route template',
    labelNames: ['method', 'route', 'status_code'] as const,
    buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5],
    registers: [this.registry],
  });

  readonly httpErrors = new Counter({
    name: 'http_server_errors_total',
    help: 'Responses with a 5xx status',
    labelNames: ['route'] as const,
    registers: [this.registry],
  });

  constructor(
    private readonly config: AppConfig,
    private readonly adapterHost: HttpAdapterHost,
    private readonly relay: OutboxRelay,
  ) {
    collectDefaultMetrics({ register: this.registry });
    const stats = () => this.relay.stats();
    new Gauge({
      name: 'outbox_pending_messages',
      help: 'Domain events waiting to be delivered',
      registers: [this.registry],
      async collect() {
        this.set((await stats()).pending);
      },
    });
    new Gauge({
      name: 'outbox_dead_letters',
      help: 'Domain events that failed every delivery attempt (alert on > 0)',
      registers: [this.registry],
      async collect() {
        this.set((await stats()).deadLetters);
      },
    });
    new Gauge({
      name: 'outbox_lag_seconds',
      help: 'How long the oldest pending event has waited',
      registers: [this.registry],
      async collect() {
        this.set((await stats()).lagMs / 1000);
      },
    });
  }

  /** Times every HTTP request (route template, so `/users/:id` is one series). */
  onModuleInit(): void {
    const instance = this.adapterHost.httpAdapter?.getInstance<FastifyInstance>();
    if (!instance?.addHook) return; // application context without HTTP (scripts, tests)
    instance.addHook('onResponse', (request, reply, done) => {
      const route = request.routeOptions.url ?? 'unmatched';
      if (!route.startsWith('/health')) {
        const labels = { method: request.method, route, status_code: String(reply.statusCode) };
        this.httpDuration.observe(labels, reply.elapsedTime / 1000);
        if (reply.statusCode >= 500) this.httpErrors.inc({ route });
      }
      done();
    });
  }

  onApplicationBootstrap(): void {
    const port = this.config.get('METRICS_PORT', { infer: true });
    if (port === 0 || this.config.get('NODE_ENV', { infer: true }) === 'test') return;
    this.server = createServer((req, res) => {
      if (req.url !== '/metrics') {
        res.writeHead(404).end();
        return;
      }
      this.registry
        .metrics()
        .then((body) => res.writeHead(200, { 'content-type': this.registry.contentType }).end(body))
        .catch(() => res.writeHead(500).end());
    });
    this.server.listen(port, () => this.logger.log(`Metrics on :${port}/metrics`));
  }

  onApplicationShutdown(): Promise<void> | void {
    if (!this.server) return;
    return new Promise((resolve) => this.server!.close(() => resolve()));
  }
}
