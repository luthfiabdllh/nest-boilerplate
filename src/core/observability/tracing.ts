import { type Attributes, SpanStatusCode, trace } from '@opentelemetry/api';
import * as Sentry from '@sentry/node';

const tracer = trace.getTracer('app');

/**
 * Runs `work` in a span (a no-op when tracing is off). Use it for work that
 * isn't an HTTP request or a database call — those are traced automatically —
 * such as outbox consumers and scheduled jobs.
 */
export function withSpan<T>(
  name: string,
  attributes: Attributes,
  work: () => Promise<T>,
): Promise<T> {
  return tracer.startActiveSpan(name, { attributes }, async (span) => {
    try {
      return await work();
    } catch (error) {
      span.recordException(error instanceof Error ? error : String(error));
      span.setStatus({ code: SpanStatusCode.ERROR });
      throw error;
    } finally {
      span.end();
    }
  });
}

/** Sends an unexpected error to Sentry (no-op without SENTRY_DSN). */
export function reportError(error: unknown, context: Record<string, unknown> = {}): void {
  if (!Sentry.isInitialized()) return;
  Sentry.captureException(error, { extra: context });
}
