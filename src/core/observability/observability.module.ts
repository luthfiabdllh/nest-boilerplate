import { Global, Module } from '@nestjs/common';
import { MetricsService } from './metrics.js';

/**
 * Metrics (Prometheus, METRICS_PORT). Tracing and Sentry are started by
 * `src/instrumentation.ts`; use `withSpan()` / `reportError()` from
 * `./tracing.js` in code.
 */
@Global()
@Module({
  providers: [MetricsService],
  exports: [MetricsService],
})
export class ObservabilityModule {}
