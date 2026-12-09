/**
 * Tracing and error tracking, started BEFORE the application is loaded:
 *
 *   node --import ./dist/instrumentation.js dist/main.js   (npm run start:prod, Docker)
 *
 * Instrumentations patch modules when they are first loaded, so this must
 * run first. It reads process.env directly (the config module isn't loaded
 * yet) — the variables are still validated by `src/core/config/env.ts`.
 *
 * - Traces (OpenTelemetry): HTTP in/out, PostgreSQL, Prisma queries, outbox
 *   consumers (`withSpan`); trace ids are added to every log line. On when
 *   OTEL_EXPORTER_OTLP_ENDPOINT is set.
 * - Errors (Sentry): on when SENTRY_DSN is set.
 */
import { register } from 'node:module';
import { existsSync } from 'node:fs';

if (existsSync('.env')) process.loadEnvFile('.env');

const env = process.env;

if (env.OTEL_EXPORTER_OTLP_ENDPOINT) {
  // Lets instrumentations patch ES modules as well as CommonJS ones.
  register('@opentelemetry/instrumentation/hook.mjs', import.meta.url);

  const [{ NodeSDK }, { OTLPTraceExporter }, http, undici, pg, pino, prisma] = await Promise.all([
    import('@opentelemetry/sdk-node'),
    import('@opentelemetry/exporter-trace-otlp-http'),
    import('@opentelemetry/instrumentation-http'),
    import('@opentelemetry/instrumentation-undici'),
    import('@opentelemetry/instrumentation-pg'),
    import('@opentelemetry/instrumentation-pino'),
    import('@prisma/instrumentation'),
  ]);

  const sdk = new NodeSDK({
    serviceName: env.OTEL_SERVICE_NAME ?? 'nest-boilerplate',
    traceExporter: new OTLPTraceExporter(), // OTEL_EXPORTER_OTLP_ENDPOINT + /v1/traces
    instrumentations: [
      new http.HttpInstrumentation({
        // Probes and scrapes would drown the real traffic.
        ignoreIncomingRequestHook: (req) => /^\/(health|metrics)/.test(req.url ?? ''),
      }),
      new undici.UndiciInstrumentation(),
      new pg.PgInstrumentation(),
      new pino.PinoInstrumentation(),
      new prisma.PrismaInstrumentation(),
    ],
  });
  sdk.start();
  const shutdown = () => void sdk.shutdown();
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
}

if (env.SENTRY_DSN) {
  const Sentry = await import('@sentry/node');
  Sentry.init({
    dsn: env.SENTRY_DSN,
    environment: env.NODE_ENV,
    release: env.APP_VERSION,
    // Errors only: tracing is OpenTelemetry's job (above). Sentry doesn't
    // register its own tracer provider by default (enableOpenTelemetrySetup).
    tracesSampleRate: 0,
  });
}
