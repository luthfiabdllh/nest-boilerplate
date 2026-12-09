import type { CursorMeta, PaginationMeta } from '@shared/application/pagination.js';

/**
 * Standard response envelope — identical to next-boilerplate
 * `src/lib/api-response.ts`: `{ success, data?, error?, meta? }`.
 *
 * Controllers return plain data (or `Paginated` / `CursorPage`); the
 * EnvelopeInterceptor and AllExceptionsFilter build the envelope.
 */
export interface ApiErrorPayload {
  code: string;
  message: string;
  details?: unknown;
  /** Correlates the response with server logs. */
  requestId?: string;
}

export interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: ApiErrorPayload;
  meta?: PaginationMeta | CursorMeta;
}
